/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { WidgetApiCommonFactory, WidgetApiModuleFactories, WidgetApiModuleName, WidgetApiTarget, createWidgetApiFactory } from '@/base/widgetApi'

const target = { widgetId: 'TEST-ID' } as WidgetApiTarget;

function callCreateWidgetApiFactory({
  commonFactory,
  moduleFactories
}: {
  commonFactory?: () => unknown,
  moduleFactories?: Record<string, () => unknown>,
}) {
  return createWidgetApiFactory(
    (commonFactory || (() => ({}))) as WidgetApiCommonFactory,
    (moduleFactories || ({})) as unknown as WidgetApiModuleFactories
  )
}

describe('WidgetApi', () => {
  describe('widgetApiFactory()', () => {
    it('should call commonFactory with right args', () => {
      const commonFactory = jest.fn();
      const widgetApiFactory = callCreateWidgetApiFactory({ commonFactory });

      widgetApiFactory(target, []);

      expect(commonFactory).toHaveBeenCalledTimes(1);
      expect(commonFactory).toHaveBeenCalledWith(target);
    })
    it('should put props returned by commonFactory into WidgetApi', () => {
      const testProps = {
        key1: 'val1',
        key2: 'val2'
      };
      const widgetApiFactory = callCreateWidgetApiFactory({ commonFactory: () => testProps });

      const gotRes = widgetApiFactory(target, []);

      expect(gotRes).toMatchObject(testProps);
    })
    it('should call moduleFactories with the target', () => {
      const moduleFactory = jest.fn();
      const moduleName: WidgetApiModuleName = 'clipboard';
      const widgetApiFactory = callCreateWidgetApiFactory({ moduleFactories: { [moduleName]: moduleFactory } });

      widgetApiFactory(target, [moduleName]);

      expect(moduleFactory).toHaveBeenCalledTimes(1);
      expect(moduleFactory).toHaveBeenCalledWith(target);
    })
    it('should put module objects returned by moduleFactories into WidgetApi', () => {
      const testProps = {
        key1: 'val1',
        key2: 'val2'
      };
      const moduleName: WidgetApiModuleName = 'clipboard';
      const widgetApiFactory = callCreateWidgetApiFactory({ moduleFactories: { [moduleName]: () => testProps } });

      const gotRes = widgetApiFactory(target, [moduleName]);

      expect(gotRes).toMatchObject({
        [moduleName]: testProps
      });
    })
    it('should only call moduleFactories specified by availableModules', () => {
      const testProps1 = {
        key1: 'val1',
        key2: 'val2'
      };
      const testProps2 = {
        key3: 'val3',
        key4: 'val4'
      };
      const testProps3 = {
        key5: 'val5',
        key6: 'val6'
      };
      const moduleName1: WidgetApiModuleName = 'clipboard';
      const moduleName2: WidgetApiModuleName = 'process';
      const moduleName3: WidgetApiModuleName = 'shell';
      const widgetApiFactory = callCreateWidgetApiFactory({
        moduleFactories: {
          [moduleName1]: () => testProps1,
          [moduleName2]: () => testProps2,
          [moduleName3]: () => testProps3,
        }
      });

      const gotRes = widgetApiFactory(target, [moduleName2, moduleName3]);

      expect(gotRes).toMatchObject({
        [moduleName2]: testProps2,
        [moduleName3]: testProps3,
      });
    })
  })
})
