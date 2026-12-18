export const XRAY_UNASSIGNED_APPLICATION = 'Без приложения';
export const XRAY_UNASSIGNED_MODULE = 'Без модуля';

function folderSegment(value: string): string {
  return value.trim().replace(/\//g, '·').replace(/\s+/g, ' ');
}

/**
 * Test Repository path: Application / Module / Xray task name.
 * Returns null when the task name is empty — that task must not be exported.
 */
export function xrayFolderPath(input: {
  application: string;
  module: string;
  xrayTaskName: string;
}): string | null {
  const taskName = folderSegment(input.xrayTaskName);
  if (!taskName) {
    return null;
  }
  const application = folderSegment(input.application) || XRAY_UNASSIGNED_APPLICATION;
  const moduleName = folderSegment(input.module) || XRAY_UNASSIGNED_MODULE;
  return `${application}/${moduleName}/${taskName}`;
}
