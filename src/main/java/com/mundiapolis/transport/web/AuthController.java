package com.mundiapolis.transport.web;

import com.mundiapolis.transport.model.Account;
import com.mundiapolis.transport.security.Guard;
import com.mundiapolis.transport.security.JwtService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.Map;

import static com.mundiapolis.transport.web.Domain.error;
import static com.mundiapolis.transport.web.Domain.str;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    private final Domain d;
    private final JwtService jwt;

    public AuthController(Domain d, JwtService jwt) {
        this.d = d;
        this.jwt = jwt;
    }

    /** body: username, password, app (student | driver | admin) */
    @PostMapping("/login")
    public Map<String, Object> login(@RequestBody Map<String, Object> body) {
        String app = str(body, "app");
        String username = str(body, "username");
        if ("student".equals(app)) username = username.toUpperCase();
        Account a = d.accounts.findById(username).orElse(null);
        String bad = "Identifiant ou mot de passe incorrect.";
        if (a == null || !d.encoder.matches(str(body, "password"), a.passwordHash)) throw error(HttpStatus.UNAUTHORIZED, bad);
        boolean roleOk = switch (app) {
            case "student" -> a.role.equals("STUDENT");
            case "admin" -> a.role.equals("ADMIN") || a.role.equals("SUPER_ADMIN");
            default -> false;
        };
        if (!roleOk) throw error(HttpStatus.UNAUTHORIZED, bad);
        if (!a.active) throw error(HttpStatus.FORBIDDEN, "Ce compte est désactivé. Contactez l'administration.");
        return session(a);
    }

    @GetMapping("/me")
    public Map<String, Object> me(HttpServletRequest req) {
        return session(Guard.user(req));
    }

    /** body: password (min 8 characters). Clears the "first login" flag. */
    @PostMapping("/change-password")
    public Map<String, Object> change(HttpServletRequest req, @RequestBody Map<String, Object> body) {
        Account a = Guard.user(req);
        String pwd = str(body, "password");
        if (pwd.length() < 8) throw error(HttpStatus.BAD_REQUEST, "Le mot de passe doit contenir au moins 8 caractères.");
        a.passwordHash = d.encoder.encode(pwd);
        a.mustChange = false;
        d.accounts.save(a);
        return session(a);
    }

    private Map<String, Object> session(Account a) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("token", jwt.create(a.username, a.role));
        m.put("username", a.username);
        m.put("name", a.displayName);
        m.put("role", a.role);
        m.put("mustChange", a.mustChange);
        return m;
    }
}
