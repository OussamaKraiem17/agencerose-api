import {
  AuthSessionState,
  isDefinitiveAuthFailure,
  isRefreshRotationConflict,
  resolveApiUrl,
  restoreAuthenticatedSession,
  takeLegacyRefreshToken,
} from "../front/src/lib/auth-session";

describe("frontend auth session", () => {
  it("keeps the access token in memory and clears it on logout", () => {
    const session = new AuthSessionState();

    expect(session.getAccessToken()).toBeNull();
    session.setAccessToken("access-token");
    expect(session.getAccessToken()).toBe("access-token");
    session.clear();
    expect(session.getAccessToken()).toBeNull();
  });

  it("migrates and removes legacy localStorage tokens", () => {
    const values = new Map([
      ["legacy-access", "old-access-token"],
      ["legacy-refresh", "old-refresh-token"],
    ]);
    const storage = {
      getItem: jest.fn((key: string) => values.get(key) ?? null),
      removeItem: jest.fn((key: string) => values.delete(key)),
    };

    expect(
      takeLegacyRefreshToken(storage, "legacy-access", "legacy-refresh"),
    ).toBe("old-refresh-token");
    expect(values.size).toBe(0);
  });

  it("shares one refresh request between concurrent callers and retries after failure", async () => {
    const session = new AuthSessionState();
    let resolveRefresh: (token: string) => void = () => undefined;
    const refresh = jest.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveRefresh = resolve;
        }),
    );

    const first = session.runRefresh(refresh);
    const second = session.runRefresh(refresh);
    expect(refresh).toHaveBeenCalledTimes(1);

    resolveRefresh("rotated-access-token");
    await expect(Promise.all([first, second])).resolves.toEqual([
      "rotated-access-token",
      "rotated-access-token",
    ]);

    const failure = jest.fn(() => Promise.reject(new Error("expired")));
    await expect(session.runRefresh(failure)).rejects.toThrow("expired");
    await expect(session.runRefresh(failure)).rejects.toThrow("expired");
    expect(failure).toHaveBeenCalledTimes(2);
  });

  it("keeps a restored session when loading favorites fails", async () => {
    const currentUser = { id: "user-1", email: "user@example.com" };

    await expect(
      restoreAuthenticatedSession(
        () => Promise.resolve(currentUser),
        () => Promise.reject(new Error("favorites unavailable")),
      ),
    ).resolves.toEqual({ currentUser, favoriteIds: [] });
  });

  it("rejects restoration when the authenticated user cannot be loaded", async () => {
    await expect(
      restoreAuthenticatedSession(
        () => Promise.reject(new Error("session expired")),
        () => Promise.resolve(["property-1"]),
      ),
    ).rejects.toThrow("session expired");
  });

  it("uses the browser hostname for the default local API URL", () => {
    expect(
      resolveApiUrl(undefined, {
        protocol: "http:",
        hostname: "127.0.0.1",
      }),
    ).toBe("http://127.0.0.1:3000/api/v1");

    expect(
      resolveApiUrl(undefined, {
        protocol: "http:",
        hostname: "localhost",
      }),
    ).toBe("http://localhost:3000/api/v1");
  });

  it("keeps an explicitly configured API URL", () => {
    expect(resolveApiUrl("https://api.example.com/api/v1/", undefined)).toBe(
      "https://api.example.com/api/v1",
    );
  });

  it("retries only the transient refresh rotation conflict", () => {
    expect(
      isRefreshRotationConflict(401, {
        code: "REFRESH_TOKEN_ROTATED",
      }),
    ).toBe(true);
    expect(isRefreshRotationConflict(401, { message: "expired" })).toBe(false);
    expect(
      isRefreshRotationConflict(403, {
        code: "REFRESH_TOKEN_ROTATED",
      }),
    ).toBe(false);
  });

  it("invalidates the session only for definitive authentication failures", () => {
    expect(isDefinitiveAuthFailure({ status: 401 })).toBe(true);
    expect(isDefinitiveAuthFailure({ status: 403 })).toBe(true);
    expect(isDefinitiveAuthFailure({ status: 429 })).toBe(false);
    expect(isDefinitiveAuthFailure({ status: 500 })).toBe(false);
    expect(isDefinitiveAuthFailure(new TypeError("network unavailable"))).toBe(
      false,
    );
  });
});
