import { shallow } from "zustand/vanilla/shallow";

import type { ServiceOptions, ServiceOptionsInput } from "@/service";
import type { Service } from "@/service";
import {
  loadJobRequests as loadJobRequestsFromLocalStorage,
  saveJobRequest as saveJobRequestToLocalStorage,
  type StoredJobRequest,
} from "@/state/jobRequests";

class JsonProperty<T> {
  readonly name: string;
  private readonly store: Storage;
  constructor(store: Storage, name: string) {
    this.store = store;
    this.name = name;
  }

  get() {
    const value = this.store.getItem(this.name);
    if (value === null) {
      return null;
    }
    try {
      return JSON.parse(value) as T;
    } catch (_error) {
      return null;
    }
  }

  set(value: T) {
    this.store.setItem(this.name, JSON.stringify(value));
  }

  delete() {
    this.store.removeItem(this.name);
  }
}

export interface ServiceProviderSelection {
  id: string;
  options: ServiceOptionsInput<ServiceOptions>;
  hasSecrets?: boolean;
}

interface ServiceProviderSecrets {
  id: string;
  connection?: ServiceOptionsInput<ServiceOptions>;
  options: ServiceOptionsInput<ServiceOptions>;
}

function matchesConnection(
  saved: ServiceProviderSelection | null,
  configured: ServiceProviderSelection,
): saved is ServiceProviderSelection {
  return (
    saved?.id === configured.id && shallow(saved.options, configured.options)
  );
}

const secretOptionNames = new Set([
  "password",
  "clientSecret",
  "refreshToken",
  "token",
  "accessToken",
  "apiKey",
]);

const serviceProviderSelection = new JsonProperty<ServiceProviderSelection>(
  localStorage,
  "eozilla.serviceProviderSelection",
);
const serviceProviderSecrets = new JsonProperty<ServiceProviderSecrets>(
  sessionStorage,
  "eozilla.serviceProviderSecrets",
);
const transientServiceProviderSelection =
  new JsonProperty<ServiceProviderSelection>(
    sessionStorage,
    "eozilla.transientServiceProviderSelection",
  );
// Cuiman and runtime deployment selections use a session-only record so startup
// does not overwrite the user's saved provider. Cuiman stores only its proxy
// URL and `authType: "none"`; upstream credentials stay in Python.

function getMatchingSecrets(selection: ServiceProviderSelection) {
  const secrets = serviceProviderSecrets.get();
  if (secrets?.id !== selection.id) return;
  if (
    selection.id === "configured" &&
    !shallow(secrets.connection, selection.options)
  ) {
    return;
  }
  return secrets.options;
}

export const storage = {
  serviceProviderSelection,
  getActiveServiceProviderSelection(): ServiceProviderSelection | null {
    return (
      transientServiceProviderSelection.get() ?? serviceProviderSelection.get()
    );
  },
  saveTransientServiceProviderSelection(selection: ServiceProviderSelection) {
    transientServiceProviderSelection.set(selection);
  },
  clearTransientServiceProviderSelection() {
    transientServiceProviderSelection.delete();
  },
  saveServiceProviderSelection(selection: ServiceProviderSelection) {
    const [options, secrets] = splitSecretOptions(selection);
    serviceProviderSelection.set({
      id: selection.id,
      options,
      hasSecrets: Object.keys(secrets).length > 0,
    });
    // Keep deployment settings separate from submitted fields such as username.
    if (transientServiceProviderSelection.get()?.id !== selection.id) {
      transientServiceProviderSelection.delete();
    }
    if (Object.keys(secrets).length > 0) {
      serviceProviderSecrets.set({
        id: selection.id,
        connection: selection.id === "configured" ? options : undefined,
        options: secrets,
      });
    } else {
      serviceProviderSecrets.delete();
    }
  },
  getServiceProviderOptions(id: string): ServiceOptionsInput<ServiceOptions> {
    const transientSelection = transientServiceProviderSelection.get();
    if (transientSelection?.id === id) {
      const selection = serviceProviderSelection.get();
      const sameConnection = matchesConnection(selection, transientSelection);
      return {
        ...transientSelection.options,
        ...(sameConnection && getMatchingSecrets(selection)),
      };
    }
    const selection = serviceProviderSelection.get();
    if (!selection || selection.id !== id) {
      return {};
    }
    return {
      ...selection.options,
      ...getMatchingSecrets(selection),
    };
  },
  hasServiceProviderSelection(): boolean {
    const transientSelection = transientServiceProviderSelection.get();
    if (
      transientSelection &&
      (transientSelection.id !== "configured" ||
        transientSelection.options.authType === "none")
    ) {
      return true;
    }
    const selection = serviceProviderSelection.get();
    if (
      !selection ||
      (transientSelection && !matchesConnection(selection, transientSelection))
    ) {
      return false;
    }
    return !selection.hasSecrets || Boolean(getMatchingSecrets(selection));
  },
  clearConfiguredCredentials() {
    const selection = this.getActiveServiceProviderSelection();
    if (selection?.id === "configured" && getMatchingSecrets(selection)) {
      serviceProviderSecrets.delete();
    }
  },
  deleteSavedServiceProviderSelection() {
    serviceProviderSelection.delete();
    serviceProviderSecrets.delete();
  },
  deleteServiceProviderSelection() {
    transientServiceProviderSelection.delete();
    this.deleteSavedServiceProviderSelection();
  },
  getJobRequests(service: Pick<Service, "storageId">) {
    return loadJobRequestsFromLocalStorage(localStorage, service);
  },
  saveJobRequest(
    service: Pick<Service, "storageId">,
    jobId: string,
    storedRequest: StoredJobRequest,
  ) {
    saveJobRequestToLocalStorage(localStorage, service, jobId, storedRequest);
  },
};

function splitSecretOptions({
  id,
  options,
}: ServiceProviderSelection): [
  ServiceOptionsInput<ServiceOptions>,
  ServiceOptionsInput<ServiceOptions>,
] {
  const publicOptions: ServiceOptionsInput<ServiceOptions> = {};
  const secrets: ServiceOptionsInput<ServiceOptions> = {};
  Object.entries(options).forEach(([name, value]) => {
    const sessionOnly =
      secretOptionNames.has(name) ||
      (id === "configured" && name === "username");
    (sessionOnly ? secrets : publicOptions)[name] = value;
  });
  return [publicOptions, secrets];
}
