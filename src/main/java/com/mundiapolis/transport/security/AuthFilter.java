package com.mundiapolis.transport.security;

import com.mundiapolis.transport.model.Account;
import com.mundiapolis.transport.repo.AccountRepo;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/** Reads the Bearer token and exposes the authenticated account as a request attribute. */
@Component
public class AuthFilter extends OncePerRequestFilter {
    public static final String ATTR = "account";
    private final JwtService jwt;
    private final AccountRepo accounts;

    public AuthFilter(JwtService jwt, AccountRepo accounts) {
        this.jwt = jwt;
        this.accounts = accounts;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        String header = req.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            String sub = jwt.verify(header.substring(7));
            if (sub != null) {
                Account a = accounts.findById(sub).orElse(null);
                if (a != null && a.active) req.setAttribute(ATTR, a);
            }
        }
        chain.doFilter(req, res);
    }
}
