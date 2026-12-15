declare namespace chrome {
  namespace runtime {
    interface MessageSender {
      id?: string;
      tab?: chrome.tabs.Tab;
      frameId?: number;
      url?: string;
      origin?: string;
    }
    interface InstalledDetails {
      reason: string;
    }
    const id: string;
    const onInstalled: { addListener(cb: (details: InstalledDetails) => void): void };
    const onStartup: { addListener(cb: () => void): void };
    const onMessage: {
      addListener(
        cb: (
          message: any,
          sender: MessageSender,
          sendResponse: (response?: any) => void
        ) => boolean | void
      ): void;
      removeListener(
        cb: (
          message: any,
          sender: MessageSender,
          sendResponse: (response?: any) => void
        ) => boolean | void
      ): void;
    };
    function sendMessage<T = any>(message: any): Promise<T>;
    function openOptionsPage(): Promise<void>;
    function getURL(path: string): string;
  }

  namespace tabs {
    interface Tab {
      id?: number;
      url?: string;
      title?: string;
      active?: boolean;
      windowId?: number;
    }
    interface QueryInfo {
      active?: boolean;
      currentWindow?: boolean;
    }
    function query(queryInfo: QueryInfo): Promise<Tab[]>;
    function sendMessage<T = any>(
      tabId: number,
      message: any,
      options?: { frameId?: number }
    ): Promise<T>;
    function create(createProperties: { url: string }): Promise<Tab>;
  }

  namespace scripting {
    interface InjectionTarget {
      tabId: number;
      allFrames?: boolean;
      frameIds?: number[];
    }
    function executeScript(injection: {
      target: InjectionTarget;
      files?: string[];
    }): Promise<any[]>;
  }

  namespace storage {
    interface StorageArea {
      get(keys?: string | string[] | null): Promise<Record<string, any>>;
      set(items: Record<string, any>): Promise<void>;
      remove(keys: string | string[]): Promise<void>;
      clear(): Promise<void>;
    }
    const local: StorageArea;
    const session: StorageArea;
  }

  namespace alarms {
    interface Alarm {
      name: string;
    }
    function create(name: string, alarmInfo: { delayInMinutes?: number }): Promise<void>;
    function clear(name: string): Promise<boolean>;
    const onAlarm: { addListener(cb: (alarm: Alarm) => void): void };
  }

  namespace idle {
    type IdleState = 'active' | 'idle' | 'locked';
    function setDetectionInterval(intervalInSeconds: number): void;
    const onStateChanged: { addListener(cb: (newState: IdleState) => void): void };
  }

  namespace permissions {
    function request(permissions: { origins: string[] }): Promise<boolean>;
  }
}

