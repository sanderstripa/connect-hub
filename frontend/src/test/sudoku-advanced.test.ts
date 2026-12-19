import { expect, test } from 'vitest';
import { recommendedSudokuSettings } from '@/lib/xray/sudoku-preset';
import { defaultSudokuAdvanced, newSudokuAdvanced, SudokuAdvancedSchema, SudokuInboundSettingsSchema } from '@/schemas/protocols/inbound/sudoku';

test('legacy Sudoku settings keep the previous tunnel behavior', () => {
  expect(SudokuInboundSettingsSchema.parse({}).advanced).toBeUndefined();
  expect(defaultSudokuAdvanced()).toMatchObject({httpMaskEnabled:false, pureDownlink:false, multiplex:'off', clientPort:1080, yamlPort:7890, paddingMin:0, paddingMax:0});
});

test('advanced settings survive parsing and invalid settings are rejected', () => {
  const parsed = SudokuInboundSettingsSchema.parse({advanced:{httpMaskEnabled:true,httpMaskMode:'ws',httpMaskTLS:true,customTable:'xpxvvpvv',paddingMin:5,paddingMax:15,reverseListen:'127.0.0.1:8081',clientPort:1081}});
  expect(parsed.advanced).toMatchObject({httpMaskMode:'ws',customTable:'xpxvvpvv',paddingMin:5,paddingMax:15,reverseListen:'127.0.0.1:8081',clientPort:1081});
  for (const settings of [{paddingMin:20,paddingMax:10},{customTable:'xxxxxxxx'},{clientPort:65536},{httpMaskMode:'unknown'}]) {
    expect(SudokuAdvancedSchema.safeParse(settings).success).toBe(false);
  }
});

test('individual key overrides preserve explicit unlimited values', () => {
  const value = SudokuAdvancedSchema.parse({downloadMbps:10,userLimits:{device:{downloadMbps:0,uploadMbps:2,monthlyGB:0}}});
  expect(value.userLimits.device).toEqual({downloadMbps:0,uploadMbps:2,monthlyGB:0});
  expect(SudokuAdvancedSchema.safeParse({userLimits:{device:{downloadMbps:-1}}}).success).toBe(false);
});

test('recommended settings match v0.5.2-2 and generate a fresh path with separate modes', () => {
  const first = recommendedSudokuSettings();
  const next = recommendedSudokuSettings();
  const parsed = SudokuInboundSettingsSchema.parse(first);
  expect(parsed.table).toBe('prefer_entropy');
  expect(newSudokuAdvanced()).toMatchObject({paddingMin:5,paddingMax:15,pureDownlink:true,multiplex:'off',httpMaskEnabled:true,httpMaskMode:'auto',clientHTTPMaskMode:'ws'});
  expect(parsed.advanced).toMatchObject({paddingMin:5,paddingMax:15,pureDownlink:true,multiplex:'off',clientMultiplex:'off',httpMaskEnabled:true,httpMaskMode:'auto',clientHTTPMaskMode:'ws',httpMaskTLS:true,managedHTTPS:true,suspiciousAction:'fallback'});
  expect(first.advanced.customTables).toEqual([]);
  expect(new Set([first.corePort, first.advanced.publicPort, Number(first.advanced.fallbackAddress.split(':')[1])]).size).toBe(3);
  expect(first.advanced.publicPort).toBeGreaterThanOrEqual(20000);
  expect(first.advanced.fallbackAddress).toMatch(/^127\.0\.0\.1:\d+$/);
  expect(first.advanced.httpMaskPath).toMatch(/^[a-z0-9]{10}$/);
  expect(next.advanced.httpMaskPath).not.toBe(first.advanced.httpMaskPath);
});
