package com.mundiapolis.transport.security;

import com.mundiapolis.transport.model.Account;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.Arrays;

/** Server-side access rules: every protected endpoint calls one of these first. */
public final class Guard {
    private Guard() {}

    public static Account user(HttpServletRequest req) {
        Object a = req.getAttribute(AuthFilter.ATTR);
        if (a == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Connexion requise");
        return (Account) a;
    }

    public static Account need(HttpServletRequest req, String... roles) {
        Account a = user(req);
        if (!Arrays.asList(roles).contains(a.role))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Accès refusé");
        return a;
    }

    public static Account student(HttpServletRequest req) { return need(req, "STUDENT"); }
    public static Account driver(HttpServletRequest req) { return need(req, "DRIVER"); }
    public static Account staff(HttpServletRequest req) { return need(req, "ADMIN", "SUPER_ADMIN"); }
    public static Account superAdmin(HttpServletRequest req) { return need(req, "SUPER_ADMIN"); }
}
