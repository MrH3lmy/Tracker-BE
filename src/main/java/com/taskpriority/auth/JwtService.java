package com.taskpriority.auth;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import com.auth0.jwt.interfaces.DecodedJWT;
import com.auth0.jwt.interfaces.JWTVerifier;
import com.taskpriority.model.Role;
import com.taskpriority.model.Tier;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;

@Service
public class JwtService {
    private static final String CLAIM_EMAIL = "email";
    private static final String CLAIM_TIER = "tier";
    private static final String CLAIM_ROLE = "role";
    private static final int MIN_SECRET_LENGTH_BYTES = 32;

    private final String secret;
    private final long accessTokenTtlMinutes;
    private Algorithm signingAlgorithm;
    private JWTVerifier verifier;

    public JwtService(
            @Value("${app.security.jwt.secret:}") String secret,
            @Value("${app.security.jwt.access-token-ttl-minutes:15}") long accessTokenTtlMinutes
    ) {
        this.secret = secret;
        this.accessTokenTtlMinutes = accessTokenTtlMinutes;
    }

    @PostConstruct
    void init() {
        byte[] key = secret == null || secret.isBlank() ? new byte[0] : secret.getBytes(StandardCharsets.UTF_8);
        if (key.length < MIN_SECRET_LENGTH_BYTES) {
            throw new IllegalStateException(
                    "app.security.jwt.secret must be set to a random string of at least "
                            + MIN_SECRET_LENGTH_BYTES + " bytes (set the JWT_SECRET environment variable).");
        }
        // Preserve JJWT's algorithm selection for existing access tokens across a rolling upgrade.
        // The configured secret determines the verifier independently of the incoming token.
        signingAlgorithm = key.length >= 64 ? Algorithm.HMAC512(key)
                : key.length >= 48 ? Algorithm.HMAC384(key) : Algorithm.HMAC256(key);
        verifier = JWT.require(signingAlgorithm).build();
    }

    public String issueAccessToken(Long userId, String email, Tier tier, Role role) {
        Instant now = Instant.now();
        return JWT.create()
                .withSubject(String.valueOf(userId))
                .withClaim(CLAIM_EMAIL, email)
                .withClaim(CLAIM_TIER, tier.name())
                .withClaim(CLAIM_ROLE, role.name())
                .withIssuedAt(now)
                .withExpiresAt(now.plus(accessTokenTtlMinutes, ChronoUnit.MINUTES))
                .sign(signingAlgorithm);
    }

    public Optional<AuthenticatedUser> parseAccessToken(String token) {
        try {
            DecodedJWT claims = verifier.verify(token);
            long userId = Long.parseLong(claims.getSubject());
            String email = claims.getClaim(CLAIM_EMAIL).asString();
            Instant issuedAt = claims.getIssuedAtAsInstant();
            Instant expiresAt = claims.getExpiresAtAsInstant();
            if (userId <= 0 || email == null || email.isBlank()
                    || issuedAt == null || expiresAt == null || !expiresAt.isAfter(issuedAt)) {
                return Optional.empty();
            }
            Tier tier = Tier.valueOf(claims.getClaim(CLAIM_TIER).asString());
            Role role = Role.valueOf(claims.getClaim(CLAIM_ROLE).asString());
            return Optional.of(new AuthenticatedUser(userId, email, tier, role));
        } catch (RuntimeException ex) {
            // Any malformed token (missing/blank claims, bad subject format, etc.) should be
            // treated as "not authenticated", never bubble up: this filter runs on every
            // request - including public endpoints like /api/v1/auth/login - and an uncaught
            // exception here escapes past the CorsFilter, stripping CORS headers from the
            // response and surfacing as a misleading browser CORS error instead of a clean 401.
            return Optional.empty();
        }
    }
}
