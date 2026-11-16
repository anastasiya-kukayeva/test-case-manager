import { create } from 'zustand';

type UiStoreState = {
  sidebarOpened: boolean;
  setSidebarOpened: (opened: boolean) => void;
  toggleSidebar: () => void;
  globalBusy: boolean;
  setGlobalBusy: (busy: boolean) => void;
  lastErrorMessage: string | null;
  setLastErrorMessage: (message: string | null) => void;
  createTestCaseRequestId: number;
  requestCreateTestCase: () => void;
  focusSearchRequestId: number;
  requestFocusSearch: () => void;
  /** Expanded parent task ids on the tasks list; survives opening a task and coming back. */
  taskListExpandedIds: string[];
  setTaskListExpandedIds: (ids: string[] | ((current: string[]) => string[])) => void;
  /** Last regression tab per list (`modules` or the unassigned tab), kept across the case editor. */
  regressionListTab: Partial<Record<'suite' | 'task', string>>;
  setRegressionListTab: (mode: 'suite' | 'task', tab: string) => void;
  /** Module names left open in the regression list, kept across the case editor. */
  regressionExpandedModules: Partial<Record<'suite' | 'task', string[]>>;
  setRegressionExpandedModules: (mode: 'suite' | 'task', names: string[]) => void;
  /** Modules showing every case at once, instead of the per-task list. */
  regressionFlatModules: Partial<Record<'suite' | 'task', string[]>>;
  setRegressionFlatModules: (mode: 'suite' | 'task', names: string[]) => void;
  /** Task ids left open under a module or on the unassigned tab. */
  regressionExpandedTasks: Partial<Record<'suite' | 'task', string[]>>;
  setRegressionExpandedTasks: (mode: 'suite' | 'task', ids: string[]) => void;
  /** Partial-match query shared by the regression lists. */
  regressionSearch: string;
  setRegressionSearch: (query: string) => void;
  /** Where the open task card was entered from. Tasks list keeps the usual back button. */
  taskOpenedFrom: 'tasks' | 'applications';
  setTaskOpenedFrom: (from: 'tasks' | 'applications') => void;
  /** Application accordions left open. Survives opening a task and coming back. */
  applicationListExpandedIds: string[];
  setApplicationListExpandedIds: (ids: string[]) => void;
  /** Module accordions left open, keyed by the application accordion value. */
  applicationModuleExpanded: Record<string, string[]>;
  setApplicationModuleExpanded: (applicationValue: string, moduleNames: string[]) => void;
  /** Keep the application and module the user opened a task from. */
  rememberApplicationSection: (applicationValue: string, moduleName: string) => void;
};

export const useUiStore = create<UiStoreState>((set, get) => ({
  sidebarOpened: true,
  setSidebarOpened: (opened) => set({ sidebarOpened: opened }),
  toggleSidebar: () => set({ sidebarOpened: !get().sidebarOpened }),
  globalBusy: false,
  setGlobalBusy: (busy) => set({ globalBusy: busy }),
  lastErrorMessage: null,
  setLastErrorMessage: (message) => set({ lastErrorMessage: message }),
  createTestCaseRequestId: 0,
  requestCreateTestCase: () => set({ createTestCaseRequestId: get().createTestCaseRequestId + 1 }),
  focusSearchRequestId: 0,
  requestFocusSearch: () => set({ focusSearchRequestId: get().focusSearchRequestId + 1 }),
  taskListExpandedIds: [],
  setTaskListExpandedIds: (ids) =>
    set((state) => ({
      taskListExpandedIds: typeof ids === 'function' ? ids(state.taskListExpandedIds) : ids,
    })),
  regressionListTab: {},
  setRegressionListTab: (mode, tab) =>
    set((state) => ({
      regressionListTab: { ...state.regressionListTab, [mode]: tab },
    })),
  regressionExpandedModules: {},
  setRegressionExpandedModules: (mode, names) =>
    set((state) => ({
      regressionExpandedModules: { ...state.regressionExpandedModules, [mode]: names },
    })),
  regressionFlatModules: {},
  setRegressionFlatModules: (mode, names) =>
    set((state) => ({
      regressionFlatModules: { ...state.regressionFlatModules, [mode]: names },
    })),
  regressionExpandedTasks: {},
  setRegressionExpandedTasks: (mode, ids) =>
    set((state) => ({
      regressionExpandedTasks: { ...state.regressionExpandedTasks, [mode]: ids },
    })),
  regressionSearch: '',
  setRegressionSearch: (query) => set({ regressionSearch: query }),
  taskOpenedFrom: 'tasks',
  setTaskOpenedFrom: (from) => set({ taskOpenedFrom: from }),
  applicationListExpandedIds: [],
  setApplicationListExpandedIds: (ids) => set({ applicationListExpandedIds: ids }),
  applicationModuleExpanded: {},
  setApplicationModuleExpanded: (applicationValue, moduleNames) =>
    set((state) => ({
      applicationModuleExpanded: {
        ...state.applicationModuleExpanded,
        [applicationValue]: moduleNames,
      },
    })),
  rememberApplicationSection: (applicationValue, moduleName) =>
    set((state) => {
      const applicationListExpandedIds = state.applicationListExpandedIds.includes(applicationValue)
        ? state.applicationListExpandedIds
        : [...state.applicationListExpandedIds, applicationValue];
      const currentModules = state.applicationModuleExpanded[applicationValue] ?? [];
      const moduleNames = currentModules.includes(moduleName)
        ? currentModules
        : [...currentModules, moduleName];
      return {
        applicationListExpandedIds,
        applicationModuleExpanded: {
          ...state.applicationModuleExpanded,
          [applicationValue]: moduleNames,
        },
      };
    }),
}));
