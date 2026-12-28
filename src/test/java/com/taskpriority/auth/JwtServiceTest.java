package com.taskpriority.auth;

import com.auth0.jwt.JWT;
import com.auth0.jwt.JWTCreator;
import com.auth0.jwt.algorithms.Algorithm;
import com.taskpriority.model.Role;
import com.taskpriority.model.Tier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class JwtServiceTest {
    private static final String TEST_KEY = "test-signing-secret-at-least-32-bytes-long!!";
    private JwtService jwtService;

    @BeforeEach
    void setUp() {
        jwtService = new JwtService(TEST_KEY, 15);
        jwtService.init();
    }

    @Test
    void blankSecretFailsFastAtStartup() {
        JwtService unset = new JwtService("", 15);
        IllegalStateException ex = assertThrows(IllegalStateException.class, unset::init);
        assertTrue(ex.getMessage().contains("app.security.jwt.secret"));
        assertTrue(ex.getMessage().contains("JWT_SECRET"));
        assertThrows(IllegalStateException.class, new JwtService(" ".repeat(64), 15)::init);
    }

    @Test
    void tooShortSecretFailsFastAtStartup() {
        JwtService tooShort = new JwtService("short-secret", 15);
        assertThrows(IllegalStateException.class, tooShort::init);
    }

    @Test
    void issuedTokenParsesBackToSameUser() {
        String token = jwtService.issueAccessToken(42L, "user@example.com", Tier.PREMIUM, Role.ADMIN);

        Optional<AuthenticatedUser> parsed = jwtService.parseAccessToken(token);

        assertTrue(parsed.isPresent());
        assertEquals(42L, parsed.get().userId());
        assertEquals("user@example.com", parsed.get().email());
        assertEquals(Tier.PREMIUM, parsed.get().tier());
        assertEquals(Role.ADMIN, parsed.get().role());
    }

    @Test
    void garbageTokenFailsToParse() {
        assertTrue(jwtService.parseAccessToken("not-a-real-token").isEmpty());
    }

    @Test
    void tokenSignedWithDifferentSecretFailsToParse() {
        JwtService other = new JwtService("a-completely-different-signing-secret-32b", 15);
        other.init();
        String token = other.issueAccessToken(1L, "a@example.com", Tier.FREE, Role.USER);

        assertTrue(jwtService.parseAccessToken(token).isEmpty());
    }

    // Public test fixtures issued by Tracker's former JJWT 0.12.6 builder with a repeated
    // test character as the secret. Preserve all three signing choices for rolling upgrades.
    @ParameterizedTest
    @CsvSource({
            "32, HS256, eyJhbGciOiJIUzI1NiJ9, -e5ufVr9m15HZZWcziL1rINt4AKSfJRzC_8KObfPdhk",
            "48, HS384, eyJhbGciOiJIUzM4NCJ9, C77wNSlzMrUTvYcvzzULd0xTAQ86_rV7ktgOXs8ffRVbTK3rc_wL5TvB5OkHOB7N",
            "64, HS512, eyJhbGciOiJIUzUxMiJ9, 3VHPP0cf-gmpVFkG0tZPcD37rx2QXQ3ieupGqMqk_j3HbbInwxDuV3AXewnhB7EFf89E7Sr2bnqkb0yGPLHojw"
    })
    void acceptsExistingTokensAndKeepsTheSameSigningAlgorithm(int bytes, String algorithm,
                                                               String header, String signature) {
        String payload = "eyJzdWIiOiI0MiIsImVtYWlsIjoidXNlckBleGFtcGxlLmNvbSIsInRpZXIiOiJQUkVNSVVNIiwicm9sZSI6IkFETUlOIiwiaWF0IjoxNTc3ODM2ODAwLCJleHAiOjQwNzA5MDg4MDB9";
        JwtService service = new JwtService("s".repeat(bytes), 15);
        service.init();
        var user = new AuthenticatedUser(42L, "user@example.com", Tier.PREMIUM, Role.ADMIN);
        assertEquals(Optional.of(user), service.parseAccessToken(header + "." + payload + "." + signature));

        String issued = service.issueAccessToken(user.userId(), user.email(), user.tier(), user.role());
        assertEquals(Optional.of(user), service.parseAccessToken(issued));
        var decoded = JWT.decode(issued);
        assertEquals(algorithm, decoded.getAlgorithm());
        assertEquals(decoded.getIssuedAtAsInstant().plus(15, ChronoUnit.MINUTES), decoded.getExpiresAtAsInstant());
    }

    private JWTCreator.Builder claims() {
        return JWT.create().withSubject("42").withClaim("email", "user@example.com")
                .withClaim("tier", "PREMIUM").withClaim("role", "ADMIN")
                .withIssuedAt(Instant.now().minusSeconds(60)).withExpiresAt(Instant.now().plusSeconds(60));
    }

    private void assertRejected(JWTCreator.Builder builder) {
        String token = builder.sign(Algorithm.HMAC256(TEST_KEY));
        assertTrue(assertDoesNotThrow(() -> jwtService.parseAccessToken(token)).isEmpty());
    }

    @Test
    void missingOrInvalidUserClaimsDoNotEscapeTheAuthenticationFilter() {
        assertRejected(JWT.create().withSubject("1").withClaim("email", "a@example.com")
                .withIssuedAt(Instant.now()).withExpiresAt(Instant.now().plusSeconds(60)));
        assertRejected(claims().withSubject("invalid"));
        assertRejected(claims().withSubject("0"));
        assertRejected(claims().withNullClaim("email"));
        assertRejected(claims().withClaim("email", " "));
        assertRejected(claims().withClaim("tier", "UNKNOWN"));
        assertRejected(claims().withClaim("role", "UNKNOWN"));
    }

    @Test
    void requiresValidIssueAndExpirationTimes() {
        assertRejected(claims().withNullClaim("exp"));
        assertRejected(claims().withNullClaim("iat"));
        assertRejected(claims().withExpiresAt(Instant.now().minusSeconds(30)));
        assertRejected(claims().withIssuedAt(Instant.now().plusSeconds(30)));
    }

    @Test
    void verifierOnlyAcceptsTheConfiguredSigningAlgorithm() {
        String key = "s".repeat(64);
        JwtService service = new JwtService(key, 15);
        service.init();
        assertTrue(service.parseAccessToken(claims().sign(Algorithm.HMAC256(key))).isEmpty());
    }
}
