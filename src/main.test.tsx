import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { render } = vi.hoisted(() => ({ render: vi.fn() }));
vi.mock("react-dom/client", () => ({ createRoot: () => ({ render }) }));
vi.mock("@/components/App", () => ({ default: () => null }));
vi.mock("@mantine/core", () => ({ MantineProvider: () => null }));
vi.mock("@mantine/notifications", () => ({ Notifications: () => null }));
vi.mock("@/components/common/CodeHighlightProvider", () => ({
  CodeHighlightProvider: () => null,
}));
vi.mock("remotestate", () => ({ RemoteStateProvider: () => () => null }));
vi.mock("@/service/swr", () => ({
  invalidateSWRKeys: vi.fn(),
  clearSWRKeys: vi.fn(),
}));

describe.skipIf(typeof document !== "undefined")("app startup", () => {
  beforeEach(() => {
    vi.resetModules();
    render.mockClear();
    let location = new URL("https://app.test/index.html");
    vi.stubGlobal("window", {
      get location() {
        return location;
      },
      history: {
        replaceState: (_data: unknown, _unused: string, url: string) => {
          location = new URL(url, location);
        },
      },
    });
    vi.stubGlobal("document", {
      title: "Eozilla",
      getElementById: () => ({}),
      querySelector: () => ({ href: "", removeAttribute: () => {} }),
    });
    function memoryStorage() {
      const values = new Map<string, string>();
      return {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
        removeItem: (key: string) => values.delete(key),
      };
    }
    vi.stubGlobal("localStorage", memoryStorage());
    vi.stubGlobal("sessionStorage", memoryStorage());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function start() {
    await import("./main");
    await vi.waitFor(() => expect(render).toHaveBeenCalledOnce());
  }

  it("opens configured login ahead of a saved service choice", async () => {
    const { storage } = await import("@/state/storage");
    storage.saveServiceProviderSelection({ id: "testing", options: {} });
    storage.saveTransientServiceProviderSelection({
      id: "cuiman",
      options: {},
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            branding: { title: "Standalone" },
            service: { apiUrl: "https://api.test/", authType: "token" },
          }),
        ),
      ),
    );
    await start();
    const { getAppState } = await import("@/store/store");
    const { getServiceProvider } = await import("@/service");
    expect(getAppState()).toMatchObject({
      serviceProviderId: null,
      dialogId: "service",
    });
    expect(storage.getServiceProviderOptions("configured")).toEqual({
      apiUrl: "https://api.test/",
      authType: "token",
    });
    expect(storage.serviceProviderSelection.get()?.id).toBe("testing");
    expect(getServiceProvider("configured").optionsSchema?.apiUrl.default).toBe(
      "https://api.test/",
    );
    expect(document.title).toBe("Standalone");
  });

  it("disconnects a rejected configured retry and keeps the runtime endpoint", async () => {
    const service = {
      apiUrl: "https://api.test/",
      authType: "login",
      loginUrl: "https://auth.test/login",
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ service }))
      .mockResolvedValueOnce(Response.json({ token: "first" }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ token: "second" }))
      .mockResolvedValueOnce(Response.json({ title: "Test API" }));
    vi.stubGlobal("fetch", fetchMock);
    await start();
    const { signIn, openDialog } = await import("@/store/actions");
    const { getAppState } = await import("@/store/store");
    const { storage } = await import("@/state/storage");
    const { getServiceProvider } = await import("@/service");
    const provider = getServiceProvider("configured");
    const loadService = () =>
      provider.createService(storage.getServiceProviderOptions("configured"));
    const login = (password: string) =>
      signIn("configured", { ...service, username: "user", password });

    await login("first");
    await expect(loadService()).rejects.toThrow(/503/);
    openDialog("service");
    await expect(login("wrong")).rejects.toThrow(/401/);
    expect(getAppState()).toMatchObject({
      serviceProviderId: null,
      dialogId: "service",
    });
    expect(storage.hasServiceProviderSelection()).toBe(false);
    expect(storage.getServiceProviderOptions("configured")).toEqual(service);
    await expect(loadService()).rejects.toThrow(/username/);
    expect(fetchMock).toHaveBeenCalledTimes(4);

    await login("second");
    expect(getAppState().serviceProviderId).toBe("configured");
    await expect(loadService()).resolves.toMatchObject({
      apiUrl: service.apiUrl,
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      service.apiUrl,
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer second" }),
      }),
    );
  });

  it("exchanges the same credentials again after the API rejects a login token", async () => {
    const service = {
      apiUrl: "https://api.test/",
      authType: "login",
      loginUrl: "https://auth.test/login",
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ service }))
      .mockResolvedValueOnce(Response.json({ token: "expired" }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ token: "fresh" }))
      .mockResolvedValueOnce(Response.json({ title: "Test API" }));
    vi.stubGlobal("fetch", fetchMock);
    await start();
    const { signIn } = await import("@/store/actions");
    const { getServiceProvider } = await import("@/service");
    const provider = getServiceProvider("configured");
    const options = { ...service, username: "user", password: "test" };

    await signIn("configured", options);
    await expect(provider.createService(options)).rejects.toThrow(/401/);
    await signIn("configured", options);
    await provider.createService(options);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      "https://app.test/config.json",
      service.loginUrl,
      service.apiUrl,
      service.loginUrl,
      service.apiUrl,
    ]);
    expect(fetchMock).toHaveBeenLastCalledWith(
      service.apiUrl,
      expect.objectContaining({
        headers: { Authorization: "Bearer fresh" },
      }),
    );
  });

  it("stays disconnected after signing out of an anonymous deployment", async () => {
    const service = { apiUrl: "https://api.test/", authType: "none" };
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ service }))
        .mockResolvedValueOnce(Response.json({ title: "Test API" })),
    );
    await start();
    const { getAppState } = await import("@/store/store");
    const { setService, signOut } = await import("@/store/actions");
    const { getServiceProvider } = await import("@/service");
    const { storage } = await import("@/state/storage");
    expect(getAppState().serviceProviderId).toBe("configured");
    setService(await getServiceProvider("configured").createService(service));
    await signOut();
    expect(getAppState()).toMatchObject({
      serviceProviderId: null,
      service: null,
      dialogId: null,
    });
    expect(storage.getServiceProviderOptions("configured")).toEqual(service);
  });

  it.each([true, false])(
    "preserves saved-selection/dialog behavior without runtime settings (saved=%s)",
    async (saved) => {
      const { storage } = await import("@/state/storage");
      if (saved)
        storage.saveServiceProviderSelection({ id: "testing", options: {} });
      storage.saveTransientServiceProviderSelection({
        id: "cuiman",
        options: {},
      });
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(new Response(null, { status: 404 })),
      );
      await start();
      const { getAppState } = await import("@/store/store");
      expect(getAppState().serviceProviderId).toBe(saved ? "testing" : null);
      expect(getAppState().dialogId).toBe(saved ? null : "service");
    },
  );

  it.each(["?launch=one-shot", "?cuiman=1"])(
    "uses Python branding and proxy settings in Cuiman mode: %s",
    async (query) => {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${query}&title=Ignored&iconUrl=ignored`,
      );
      const fetchMock = vi
        .fn()
        .mockImplementation(async (url: URL | string) => {
          if (String(url).includes("_cuiman/launch"))
            return new Response(null, { status: 204 });
          return new Response(
            JSON.stringify({
              branding: {
                title: "Python",
                icon: { url: "./_cuiman/assets/icon" },
              },
              service: "ignored",
            }),
          );
        });
      vi.stubGlobal("fetch", fetchMock);
      await start();
      const { storage } = await import("@/state/storage");
      const { getServiceProviders } = await import("@/service");
      expect(getServiceProviders().map((p) => p.id)).toEqual(["cuiman"]);
      expect(storage.getServiceProviderOptions("cuiman")).toEqual({
        apiUrl: new URL("./_cuiman/service/", window.location.href).toString(),
        authType: "none",
      });
      expect(document.title).toBe("Python");
      expect(window.location.search).toContain("cuiman=1");
      expect(window.location.search).not.toContain("launch=");
      if (query.includes("launch"))
        expect(fetchMock.mock.calls[0][0]).toBe("./_cuiman/launch");
    },
  );

  it("rejects direct service configuration after resetting a Cuiman connection", async () => {
    window.history.replaceState(null, "", "/index.html?cuiman=1");
    const fetchMock = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    await start();
    const { resetState, signIn } = await import("@/store/actions");
    const { getAppState } = await import("@/store/store");
    const { storage } = await import("@/state/storage");

    resetState();
    expect(getAppState().serviceProviderId).toBeNull();
    await expect(
      signIn("cuiman", {
        apiUrl: "https://processing.test/",
        authType: "none",
      }),
    ).rejects.toThrow("must use its local API proxy");
    expect(storage.getActiveServiceProviderSelection()).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows a startup error for a Cuiman authentication failure", async () => {
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}?cuiman=1`,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 401 })),
    );
    await start();
    expect(render.mock.calls[0][0]).toContain("config.json): HTTP 401");
  });
});
