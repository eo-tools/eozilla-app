import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function createStorageMock() {
  const data = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => (data.has(key) ? data.get(key)! : null)),
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      data.delete(key);
    }),
    clear: vi.fn(() => {
      data.clear();
    }),
  } as unknown as Storage;
}

describe("storage", () => {
  let storageModule: typeof import("./storage");

  beforeEach(async () => {
    vi.resetModules();
    vi.stubGlobal("localStorage", createStorageMock());
    vi.stubGlobal("sessionStorage", createStorageMock());
    storageModule = await import("./storage");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("round-trips json values through localStorage", () => {
    const selection = {
      id: "custom",
      options: { apiUrl: "https://example.com" },
    };

    storageModule.storage.serviceProviderSelection.set(selection);
    expect(storageModule.storage.serviceProviderSelection.get()).toEqual(
      selection,
    );
  });

  it("returns null for missing or invalid json values", () => {
    expect(storageModule.storage.serviceProviderSelection.get()).toBeNull();

    localStorage.setItem("eozilla.serviceProviderSelection", "{invalid");
    expect(storageModule.storage.serviceProviderSelection.get()).toBeNull();
  });

  it("deletes values from localStorage", () => {
    storageModule.storage.serviceProviderSelection.set({
      id: "test",
      options: {},
    });
    storageModule.storage.serviceProviderSelection.delete();

    expect(storageModule.storage.serviceProviderSelection.get()).toBeNull();
  });

  it("keeps secrets in session storage", () => {
    storageModule.storage.saveServiceProviderSelection({
      id: "custom",
      options: {
        apiUrl: "https://example.com",
        accessToken: "secret",
      },
    });

    expect(storageModule.storage.serviceProviderSelection.get()).toEqual({
      id: "custom",
      options: { apiUrl: "https://example.com" },
      hasSecrets: true,
    });
    expect(storageModule.storage.getServiceProviderOptions("custom")).toEqual({
      apiUrl: "https://example.com",
      accessToken: "secret",
    });
  });

  it("uses a transient selection without replacing the standalone selection", () => {
    storageModule.storage.saveServiceProviderSelection({
      id: "custom",
      options: { apiUrl: "https://standalone.example.test" },
    });

    storageModule.storage.saveTransientServiceProviderSelection({
      id: "cuiman",
      options: { apiUrl: "https://cuiman.example.test/_cuiman/service/" },
    });

    expect(storageModule.storage.serviceProviderSelection.get()).toEqual({
      id: "custom",
      options: { apiUrl: "https://standalone.example.test" },
      hasSecrets: false,
    });
    expect(storageModule.storage.getActiveServiceProviderSelection()).toEqual({
      id: "cuiman",
      options: { apiUrl: "https://cuiman.example.test/_cuiman/service/" },
    });
    expect(storageModule.storage.getServiceProviderOptions("cuiman")).toEqual({
      apiUrl: "https://cuiman.example.test/_cuiman/service/",
    });
  });

  it("persists immutable job requests separately by service", () => {
    const service = {
      storageId: "https://example.test/api/",
    };
    const request = {
      inputs: { value: "original" },
      outputs: { result: { transmissionMode: "reference" as const } },
    };

    storageModule.storage.saveJobRequest(service, "job-1", {
      processId: "process-a",
      request,
    });
    request.inputs.value = "edited later";

    expect(storageModule.storage.getJobRequests(service)).toEqual({
      "job-1": {
        processId: "process-a",
        request: {
          inputs: { value: "original" },
          outputs: { result: { transmissionMode: "reference" } },
        },
      },
    });
    expect(
      storageModule.storage.getJobRequests({
        ...service,
        storageId: "https://other.example.test/api/",
      }),
    ).toEqual({});
  });

  it("keeps runtime service precedence and uses credentials only for the same connection", () => {
    const { storage } = storageModule;
    storage.saveServiceProviderSelection({
      id: "configured",
      options: {
        apiUrl: "https://old.test/",
        authType: "token",
        accessToken: "old-secret",
      },
    });
    storage.saveTransientServiceProviderSelection({
      id: "configured",
      options: {
        apiUrl: "https://new.test/",
        authType: "token",
      },
    });
    expect(storage.getServiceProviderOptions("configured")).toEqual({
      apiUrl: "https://new.test/",
      authType: "token",
    });
    storage.saveServiceProviderSelection({
      id: "configured",
      options: {
        apiUrl: "https://new.test/",
        authType: "token",
        accessToken: "new-secret",
      },
    });
    expect(storage.getServiceProviderOptions("configured")).toEqual({
      apiUrl: "https://new.test/",
      authType: "token",
      accessToken: "new-secret",
    });
    expect(
      sessionStorage.getItem("eozilla.transientServiceProviderSelection"),
    ).not.toContain("secret");
    storage.deleteServiceProviderSelection();
    expect(storage.getActiveServiceProviderSelection()).toBeNull();
  });

  it("clears transient selections when returning to ordinary standalone startup", () => {
    const { storage } = storageModule;
    storage.saveServiceProviderSelection({ id: "testing", options: {} });
    storage.saveTransientServiceProviderSelection({
      id: "cuiman",
      options: {},
    });
    storage.clearTransientServiceProviderSelection();
    expect(storage.getActiveServiceProviderSelection()?.id).toBe("testing");
  });

  async function signInOtherTab(options: Record<string, string>) {
    // Another tab shares localStorage but has its own sessionStorage.
    vi.resetModules();
    vi.stubGlobal("sessionStorage", createStorageMock());
    const { storage } = await import("./storage");
    storage.saveTransientServiceProviderSelection({
      id: "configured",
      options,
    });
    storage.saveServiceProviderSelection({
      id: "configured",
      options: { ...options, username: "second", password: "second-secret" },
    });
    return storage;
  }

  it("keeps configured username and password together when another tab signs in", async () => {
    const { storage } = storageModule;
    const options = { apiUrl: "https://api.test/", authType: "basic" };
    storage.saveTransientServiceProviderSelection({
      id: "configured",
      options,
    });
    const first = { ...options, username: "first", password: "first-secret" };
    storage.saveServiceProviderSelection({ id: "configured", options: first });

    await signInOtherTab(options);
    expect(storage.getServiceProviderOptions("configured")).toEqual(first);
  });

  it.each([
    { apiUrl: "https://other-api.test/" },
    { loginUrl: "https://other-auth.test/login" },
  ])(
    "requires a fresh login after another tab switches to %o",
    async (change) => {
      const { storage } = storageModule;
      const first = {
        apiUrl: "https://api.test/",
        authType: "login",
        loginUrl: "https://auth.test/login",
      };
      const second = { ...first, ...change };
      storage.saveTransientServiceProviderSelection({
        id: "configured",
        options: first,
      });
      storage.saveServiceProviderSelection({
        id: "configured",
        options: { ...first, username: "first", password: "first-secret" },
      });

      const otherTab = await signInOtherTab(second);

      // The first tab reloads with the new deployment and its old sessionStorage.
      storage.clearTransientServiceProviderSelection();
      storage.saveTransientServiceProviderSelection({
        id: "configured",
        options: second,
      });
      expect(storage.hasServiceProviderSelection()).toBe(false);
      expect(storage.getServiceProviderOptions("configured")).toEqual(second);
      expect(otherTab.hasServiceProviderSelection()).toBe(true);
      expect(otherTab.getServiceProviderOptions("configured").username).toBe(
        "second",
      );
    },
  );

  it("does not restore a token after removing a custom token header", () => {
    const { storage } = storageModule;
    const options = { apiUrl: "https://api.test/", authType: "token" };
    storage.saveServiceProviderSelection({
      id: "configured",
      options: {
        ...options,
        useBearer: false,
        accessTokenHeader: "X-Test",
        accessToken: "test-token",
      },
    });
    storage.saveTransientServiceProviderSelection({
      id: "configured",
      options,
    });
    expect(storage.hasServiceProviderSelection()).toBe(false);
    expect(storage.getServiceProviderOptions("configured")).toEqual(options);
  });

  it("ignores configured credentials saved without a connection", () => {
    const { storage } = storageModule;
    const options = { apiUrl: "https://api.test/", authType: "token" };
    storage.saveTransientServiceProviderSelection({
      id: "configured",
      options,
    });
    storage.serviceProviderSelection.set({
      id: "configured",
      options,
      hasSecrets: true,
    });
    sessionStorage.setItem(
      "eozilla.serviceProviderSecrets",
      JSON.stringify({ id: "configured", options: { accessToken: "legacy" } }),
    );
    expect(storage.hasServiceProviderSelection()).toBe(false);
    expect(storage.getServiceProviderOptions("configured")).toEqual(options);
  });

  it("retains login inputs for the same configured connection after reload", () => {
    const { storage } = storageModule;
    const options = {
      apiUrl: "https://api.test/",
      authType: "login",
      loginUrl: "https://auth.test/login",
    };
    storage.saveServiceProviderSelection({
      id: "configured",
      options: {
        ...options,
        username: "user",
        password: "secret",
      },
    });
    storage.saveTransientServiceProviderSelection({
      id: "configured",
      options,
    });
    expect(storage.hasServiceProviderSelection()).toBe(true);
    expect(storage.getServiceProviderOptions("configured")).toEqual({
      ...options,
      username: "user",
      password: "secret",
    });
    storage.saveTransientServiceProviderSelection({
      id: "configured",
      options: {
        ...options,
        loginUrl: "https://other.test/login",
      },
    });
    expect(storage.hasServiceProviderSelection()).toBe(false);
    expect(storage.getServiceProviderOptions("configured")).toEqual({
      ...options,
      loginUrl: "https://other.test/login",
    });
  });
});
