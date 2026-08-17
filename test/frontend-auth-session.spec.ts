import {
  AuthSessionState,
  takeLegacyRefreshToken,
} from '../front/src/lib/auth-session';

describe('frontend auth session', () => {
  it('keeps the access token in memory and clears it on logout', () => {
    const session = new AuthSessionState();

    expect(session.getAccessToken()).toBeNull();
    session.setAccessToken('access-token');
    expect(session.getAccessToken()).toBe('access-token');
    session.clear();
    expect(session.getAccessToken()).toBeNull();
  });

  it('migrates and removes legacy localStorage tokens', () => {
    const values = new Map([
      ['legacy-access', 'old-access-token'],
      ['legacy-refresh', 'old-refresh-token'],
    ]);
    const storage = {
      getItem: jest.fn((key: string) => values.get(key) ?? null),
      removeItem: jest.fn((key: string) => values.delete(key)),
    };

    expect(
      takeLegacyRefreshToken(storage, 'legacy-access', 'legacy-refresh'),
    ).toBe('old-refresh-token');
    expect(values.size).toBe(0);
  });

  it('shares one refresh request between concurrent callers and retries after failure', async () => {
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

    resolveRefresh('rotated-access-token');
    await expect(Promise.all([first, second])).resolves.toEqual([
      'rotated-access-token',
      'rotated-access-token',
    ]);

    const failure = jest.fn(() => Promise.reject(new Error('expired')));
    await expect(session.runRefresh(failure)).rejects.toThrow('expired');
    await expect(session.runRefresh(failure)).rejects.toThrow('expired');
    expect(failure).toHaveBeenCalledTimes(2);
  });
});
