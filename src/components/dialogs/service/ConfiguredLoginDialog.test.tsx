import { MantineProvider } from "@mantine/core";
import "@mantine/core/styles.css";
import { createRoot, type Root } from "react-dom/client";
import { SWRConfig, unstable_serialize } from "swr";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppServiceConfig } from "@/config/bootstrap";
import { registerServiceProvider } from "@/service";
import { CustomServiceProvider } from "@/service/providers/custom";
import { invalidateSWRKeys, swrKeys } from "@/service/swr";

describe.skipIf(typeof document === "undefined")("configured login", () => {
  const config = { apiUrl: "https://api.test/", authType: "basic" } as const;
  const cache = SWRConfig.defaultValue.cache;
  let root: Root;
  let container: HTMLDivElement;
  let unregister: () => void;

  async function render(
    serviceConfig: AppServiceConfig = config,
    compact = false,
  ) {
    const { storage } = await import("@/state/storage");
    const { initAppStore, getAppState } = await import("@/store/store");
    const { ConfiguredLoginDialog } = await import("./ConfiguredLoginDialog");
    const { default: Header } = await import("@/components/Header");
    const { useJobList } = await import("@/store/hooks");
    function Jobs() {
      useJobList();
      return null;
    }
    unregister = registerServiceProvider(
      new CustomServiceProvider({ id: "configured" }),
    );
    storage.saveTransientServiceProviderSelection({
      id: "configured",
      options: serviceConfig,
    });
    initAppStore(() => {});
    const retry = vi.fn();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    root.render(
      <MantineProvider env="test">
        <SWRConfig value={{ onErrorRetry: retry }}>
          {!compact && <Header configured />}
          <ConfiguredLoginDialog
            serviceConfig={serviceConfig}
            compact={compact}
          />
          <Jobs />
        </SWRConfig>
      </MantineProvider>,
    );
    await vi.waitFor(() => expect(document.querySelector("form")).toBeTruthy());
    return { storage, getAppState, retry };
  }

  function submit() {
    document.querySelector<HTMLInputElement>('[name="username"]')!.value =
      "demo";
    document.querySelector<HTMLInputElement>('[name="password"]')!.value =
      "test";
    document.querySelector("form")!.requestSubmit();
  }

  afterEach(async () => {
    root.unmount();
    container.remove();
    unregister();
    const { storage } = await import("@/state/storage");
    storage.deleteServiceProviderSelection();
    await invalidateSWRKeys({ serviceProviderId: "configured" }, true);
    vi.unstubAllGlobals();
  });

  it.each([401, 403])(
    "stops automatic retries and forgets credentials on %i",
    async (status) => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          status === 401
            ? new Response(null, { status })
            : Response.json({ type: "denied", status }, { status }),
        )
        .mockImplementation(async () =>
          Response.json({ title: "Test", jobs: [] }),
        );
      vi.stubGlobal("fetch", fetchMock);
      const { storage, retry, getAppState } = await render();
      submit();
      await vi.waitFor(() => {
        expect(document.querySelector('[role="alert"]')).toBeTruthy();
        expect(getAppState().serviceProviderId).toBeNull();
      });
      expect(retry).not.toHaveBeenCalled();
      expect(storage.hasServiceProviderSelection()).toBe(false);
      expect(storage.getServiceProviderOptions("configured")).toEqual(config);
      expect(fetchMock).toHaveBeenCalledOnce();
      document
        .querySelector<HTMLElement>('[role="dialog"] header button')!
        .click();
      await vi.waitFor(() => expect(document.querySelector("form")).toBeNull());
      document.querySelector<HTMLElement>('[aria-label="Log in"]')!.click();
      await vi.waitFor(() =>
        expect(document.querySelector("form")).toBeTruthy(),
      );
      submit();
      await vi.waitFor(() => expect(getAppState().service).toBeTruthy());
      expect(storage.hasServiceProviderSelection()).toBe(true);
    },
  );

  it("stops a restored login when Sen4CAP rejects the credentials", async () => {
    const service = {
      ...config,
      authType: "login",
      loginUrl: "https://api.test/login",
    } as const;
    const { storage } = await import("@/state/storage");
    storage.saveServiceProviderSelection({
      id: "configured",
      options: { ...service, username: "demo", password: "test" },
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 405 })),
    );
    const { retry, getAppState } = await render(service);
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      "Invalid username or password",
    );
    expect(getAppState().serviceProviderId).toBeNull();
    expect(retry).not.toHaveBeenCalled();
    expect(storage.getServiceProviderOptions("configured")).toEqual(service);
  });

  it("still allows a retry after a temporary outage", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 503 })),
    );
    const { storage, retry } = await render();
    submit();
    await vi.waitFor(() => expect(retry).toHaveBeenCalledOnce());
    expect(storage.hasServiceProviderSelection()).toBe(true);
  });

  it("clears the service and jobs on logout without fetching again", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      Response.json(
        url.endsWith("/jobs")
          ? { jobs: [{ jobID: "previous" }] }
          : { title: "Test" },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { getAppState } = await render();
    const { signOut } = await import("@/store/actions");
    submit();
    const serviceKey = unstable_serialize(swrKeys.service("configured"));
    const jobsKey = unstable_serialize(["jobList", "configured"]);
    await vi.waitFor(() => expect(cache.get(jobsKey)?.data).toBeDefined());
    expect(cache.get(serviceKey)?.data).toBe(getAppState().service);
    fetchMock.mockClear();
    await signOut();
    expect(cache.get(serviceKey)?.data).toBeUndefined();
    expect(cache.get(jobsKey)?.data).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the compact login open until connected", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ jobs: [] })),
    );
    const { getAppState } = await render(config, true);
    expect(document.querySelector('[role="dialog"] header button')).toBeNull();
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    document.querySelector<HTMLElement>(".mantine-Modal-overlay")!.click();
    expect(getAppState().dialogId).toBe("service");
    submit();
    await vi.waitFor(() => expect(getAppState().dialogId).toBeNull());
    expect(getAppState().service).toBeTruthy();
  });
});
