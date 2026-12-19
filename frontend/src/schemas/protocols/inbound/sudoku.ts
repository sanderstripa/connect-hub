import { z } from 'zod';
import { MtprotoClientSchema } from './mtproto';

export const SudokuClientSchema = MtprotoClientSchema.omit({ adTag: true, secret: true }).extend({
  id: z.string().default(''),
  sudokuKey:z.string().default(''),
});
const port = z.number().int().min(1).max(65535);
const table = z.string().refine(value => !value || (/^[xpv]{8}$/i.test(value) &&
  (value.match(/x/gi)?.length ?? 0) === 2 &&
  (value.match(/p/gi)?.length ?? 0) === 2 &&
  (value.match(/v/gi)?.length ?? 0) === 4), 'Expected 2 x, 2 p, 4 v');
export const SudokuUserLimitsSchema = z.object({
  downloadMbps: z.number().min(0).default(0),
  uploadMbps: z.number().min(0).default(0),
  monthlyGB: z.number().min(0).default(0),
});
export type SudokuUserLimits = z.infer<typeof SudokuUserLimitsSchema>;
export const SudokuAdvancedSchema = z.object({
  name: z.string().default(''),
  paddingMin: z.number().int().min(0).max(100).default(0),
  paddingMax: z.number().int().min(0).max(100).default(0),
  customTable: table.default(''),
  customTables: z.array(table).max(32).default([]),
  pureDownlink: z.boolean().default(false),
  multiplex: z.enum(['off', 'auto', 'on']).default('off'),
  clientMultiplex: z.enum(['', 'off', 'auto', 'on']).default(''),
  suspiciousAction: z.enum(['fallback', 'silent']).default('fallback'),
  fallbackAddress: z.string().default('127.0.0.1:1'),
  httpMaskEnabled: z.boolean().default(false),
  httpMaskMode: z.enum(['legacy', 'stream', 'poll', 'auto', 'ws']).default('auto'),
  clientHTTPMaskMode: z.enum(['', 'legacy', 'stream', 'poll', 'auto', 'ws']).default(''),
  httpMaskTLS: z.boolean().default(false),
  httpMaskHost: z.string().default(''),
  httpMaskPath: z.string().regex(/^[a-zA-Z0-9._~-]*$/).default(''),
  reverseListen: z.string().default(''),
  reverseRoutes: z.array(z.object({path:z.string(),target:z.string(),strip_prefix:z.boolean().default(true),host_header:z.string().optional()})).max(32).default([]),
  externalController: z.string().default(''),
  controllerSecret: z.string().default(''),
  publicPort: z.number().int().min(0).max(65535).default(0),
  managedHTTPS: z.boolean().default(false),
  publicHost: z.string().default(''),
  clientPort: port.default(1080),
  clientRuleURLs: z.array(z.string().max(2048)).max(64).default([]),
  yamlPort: port.default(7890),
  downloadMbps: z.number().min(0).default(0),
  uploadMbps: z.number().min(0).default(0),
  monthlyGB: z.number().min(0).default(0),
  userLimits: z.record(z.string(), SudokuUserLimitsSchema).default({}),
}).refine(value => value.paddingMax >= value.paddingMin, {
  path: ['paddingMax'], message: 'Maximum padding must be greater than or equal to minimum padding',
});
export const defaultSudokuAdvanced = () => SudokuAdvancedSchema.parse({});
// Keep parsing defaults for old saved records. The v0.5.2-2 templates apply only to new connections.
export const newSudokuAdvanced = () => SudokuAdvancedSchema.parse({
  paddingMin: 5, paddingMax: 15, pureDownlink: true,
  multiplex: 'off', clientMultiplex: 'off',
  httpMaskEnabled: true, httpMaskMode: 'auto', clientHTTPMaskMode: 'ws',
});
export const SudokuInboundSettingsSchema = z.object({
  masterKey: z.string().default(''),
  publicKey: z.string().default(''),
  aead: z.enum(['chacha20-poly1305', 'aes-128-gcm', 'none']).default('chacha20-poly1305'),
  table: z
    .enum(['prefer_ascii', 'prefer_entropy', 'up_ascii_down_entropy', 'up_entropy_down_ascii'])
    .default('prefer_ascii'),
  clients: z.array(SudokuClientSchema).default([]),
  advanced: SudokuAdvancedSchema.optional(),
  legacyId: z.string().optional(),
  legacyDevices: z.record(z.string(), z.string()).optional(),
  revokedKeyHashes: z.array(z.string()).optional(),
});
export type SudokuInboundSettings = z.infer<typeof SudokuInboundSettingsSchema>;
