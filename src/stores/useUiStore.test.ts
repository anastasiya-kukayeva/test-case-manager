import { beforeEach, describe, expect, it } from 'vitest';
import { useUiStore } from '@/stores/useUiStore';

describe('rememberApplicationSection', () => {
  beforeEach(() => {
    useUiStore.setState({
      applicationListExpandedIds: [],
      applicationModuleExpanded: {},
    });
  });

  it('leaves the application and module open and keeps sections already open', () => {
    useUiStore.getState().setApplicationListExpandedIds(['other']);
    useUiStore.getState().setApplicationModuleExpanded('app', ['Модуль 1']);

    useUiStore.getState().rememberApplicationSection('app', 'Модуль 2');
    useUiStore.getState().rememberApplicationSection('app', 'Модуль 2');

    expect(useUiStore.getState().applicationListExpandedIds).toEqual(['other', 'app']);
    expect(useUiStore.getState().applicationModuleExpanded.app).toEqual(['Модуль 1', 'Модуль 2']);
  });
});
