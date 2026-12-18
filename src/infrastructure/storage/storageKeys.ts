export const StorageKeys = {
  SETTINGS: 'settings',
  RECENT_PROJECTS: 'recentProjects',
  HIDDEN_TASK_FILE_PATHS: 'hiddenTaskFilePaths',
  LAST_OPENED_PROJECT_PATH: 'lastOpenedProjectPath',
  WINDOW_BOUNDS: 'windowBounds',
  DIRECTORY_PEOPLE: 'directoryPeople',
  DIRECTORY_APPLICATIONS: 'directoryApplications',
  DIRECTORY_MODULES: 'directoryModules',
  DIRECTORY_ENVIRONMENTS: 'directoryEnvironments',
  DIRECTORY_APPLICATIONS_SEEDED: 'directoryApplicationsSeeded',
  XRAY_CONNECTION: 'xrayConnection',
} as const;

export type StorageKey = (typeof StorageKeys)[keyof typeof StorageKeys];
