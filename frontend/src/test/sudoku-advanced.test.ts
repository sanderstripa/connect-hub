import { expect, test } from 'vitest';
import { defaultSudokuAdvanced, SudokuAdvancedSchema, SudokuInboundSettingsSchema } from '@/schemas/protocols/inbound/sudoku';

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
