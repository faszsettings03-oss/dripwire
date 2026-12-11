import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {defineConfig} from 'vite';
import {
  buildGameModificationState,
  buildMobileConfigXml,
  DEFAULT_FEATURE_CONFIG,
  type FreeFireFeatureConfig,
  FREEFIRE_LOCALCONFIG_PAYLOAD,
  FREEFIRE_LOCALCONFIG_RAW_JSON,
  KEY_ACTIVATED_AT_MS,
  KEY_EXPIRES_AT_MS,
  VALID_PRODUCT_KEY,
} from './src/mobileconfig.ts';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FF_TH_DOCS_DIR = path.resolve(
  ROOT_DIR,
  'public/Application/com.dts.freefireth/Documents'
);
const FF_MAX_DOCS_DIR = path.resolve(
  ROOT_DIR,
  'public/Application/com.dts.freefiremax/Documents'
);
const FF_TH_LOCALCONFIG_FILE = path.join(FF_TH_DOCS_DIR, 'localconfig.json');
const FF_MAX_LOCALCONFIG_FILE = path.join(FF_MAX_DOCS_DIR, 'localconfig.json');
const KEY_EXPIRY_FILE = path.resolve(ROOT_DIR, '.drip-key-30d.json');

interface PersistedKeyExpiry {
  productKey: string;
  activatedAt: number;
  expiresAt: number;
}

function getPersistedKeyExpiry(): PersistedKeyExpiry {
  try {
    if (fs.existsSync(KEY_EXPIRY_FILE)) {
      const raw = fs.readFileSync(KEY_EXPIRY_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        parsed.productKey === VALID_PRODUCT_KEY &&
        typeof parsed.activatedAt === 'number' &&
        typeof parsed.expiresAt === 'number' &&
        parsed.activatedAt === KEY_ACTIVATED_AT_MS &&
        parsed.expiresAt === KEY_EXPIRES_AT_MS
      ) {
        return parsed;
      }
    }
    const payload: PersistedKeyExpiry = {
      productKey: VALID_PRODUCT_KEY,
      activatedAt: KEY_ACTIVATED_AT_MS,
      expiresAt: KEY_EXPIRES_AT_MS,
    };
    fs.writeFileSync(KEY_EXPIRY_FILE, JSON.stringify(payload, null, 2), 'utf-8');
    return payload;
  } catch {
    return {
      productKey: VALID_PRODUCT_KEY,
      activatedAt: KEY_ACTIVATED_AT_MS,
      expiresAt: KEY_EXPIRES_AT_MS,
    };
  }
}

let activeFeatures: FreeFireFeatureConfig = {
  ...DEFAULT_FEATURE_CONFIG,
};

function syncOfficialLocalConfigFilesOnDisk(
  featuresUpdate: Partial<FreeFireFeatureConfig> & {enabled?: boolean}
): void {
  const nextAimbot =
    typeof featuresUpdate.aimHackSafe === 'boolean'
      ? featuresUpdate.aimHackSafe
      : typeof featuresUpdate.enabled === 'boolean'
        ? featuresUpdate.enabled
        : activeFeatures.aimHackSafe;

  activeFeatures = {
    aimHackSafe: nextAimbot,
    firing: nextAimbot
      ? typeof featuresUpdate.firing === 'boolean'
        ? featuresUpdate.firing
        : activeFeatures.firing
      : false,
    scoping: nextAimbot
      ? typeof featuresUpdate.scoping === 'boolean'
        ? featuresUpdate.scoping
        : activeFeatures.scoping
      : false,
    aimFovEnabled:
      typeof featuresUpdate.aimFovEnabled === 'boolean'
        ? featuresUpdate.aimFovEnabled
        : activeFeatures.aimFovEnabled,
    aimFov:
      typeof featuresUpdate.aimFov === 'number' &&
      !Number.isNaN(featuresUpdate.aimFov)
        ? Math.max(31, Math.min(180, Math.round(featuresUpdate.aimFov)))
        : activeFeatures.aimFov,
    speedHack:
      typeof featuresUpdate.speedHack === 'boolean'
        ? featuresUpdate.speedHack
        : activeFeatures.speedHack,
  };

  try {
    fs.mkdirSync(FF_TH_DOCS_DIR, {recursive: true});
    fs.mkdirSync(FF_MAX_DOCS_DIR, {recursive: true});

    if (activeFeatures.aimHackSafe) {
      fs.writeFileSync(
        FF_TH_LOCALCONFIG_FILE,
        `${FREEFIRE_LOCALCONFIG_RAW_JSON}\n`,
        'utf-8'
      );
      fs.writeFileSync(
        FF_MAX_LOCALCONFIG_FILE,
        `${FREEFIRE_LOCALCONFIG_RAW_JSON}\n`,
        'utf-8'
      );
    } else {
      if (fs.existsSync(FF_TH_LOCALCONFIG_FILE)) {
        fs.unlinkSync(FF_TH_LOCALCONFIG_FILE);
      }
      if (fs.existsSync(FF_MAX_LOCALCONFIG_FILE)) {
        fs.unlinkSync(FF_MAX_LOCALCONFIG_FILE);
      }
    }
  } catch {
    // ignore fs errors in read-only environments
  }
}

const handleCustomRoutes = (req: any, res: any, next: any) => {
  const urlObj = new URL(req.url || '/', 'http://localhost');

  // Persistent 30-day Key Expiry Status Endpoint (never resets when unused)
  if (urlObj.pathname === '/api/key/status') {
    const keyInfo = getPersistedKeyExpiry();
    const serverNow = Date.now();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        productKey: keyInfo.productKey,
        activatedAt: keyInfo.activatedAt,
        expiresAt: keyInfo.expiresAt,
        durationDays: 30,
        serverNow,
        remainingMs: Math.max(0, keyInfo.expiresAt - serverNow),
        expired: serverNow >= keyInfo.expiresAt,
      })
    );
    return;
  }

  // Hiddify Subscription & Direct Add Config Endpoint
  if (
    urlObj.pathname === '/api/hiddify/config' ||
    urlObj.pathname === '/api/hiddify/sub'
  ) {
    const keyInfo = getPersistedKeyExpiry();
    const serverParam = urlObj.searchParams.get('server') || 'Brazil #0';
    let host = 'br0.dripwire.net:443';
    let name = 'DRIP WIRE - Brazil #0';
    if (serverParam.includes('India')) {
      host = 'in0.dripwire.net:443';
      name = 'DRIP WIRE - India #0';
    } else if (serverParam.includes('Singapore')) {
      host = 'sg0.dripwire.net:443';
      name = 'DRIP WIRE - Singapore #0';
    }

    // Standard Shadowsocks URI for Hiddify
    const proxyUri = `ss://YWVzLTEyOC1nY206ZHJpcHdpcmUyOTgzMDQy@${host}#${encodeURIComponent(
      name
    )}`;
    const base64Body = Buffer.from(proxyUri + '\n').toString('base64');

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader(
      'Subscription-Userinfo',
      `upload=0; download=1048576; total=1073741824000; expire=${Math.floor(
        keyInfo.expiresAt / 1000
      )}`
    );
    res.setHeader('Profile-Update-Interval', '24');
    res.setHeader('Profile-Title', name);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.statusCode = 200;
    res.end(base64Body);
    return;
  }

  // Official Game Modification File & Features Sync Endpoint
  if (
    urlObj.pathname === '/api/freefire/localconfig' ||
    urlObj.pathname === '/api/freefire/modifications' ||
    urlObj.pathname === '/api/localconfig/inject'
  ) {
    if (req.method === 'POST' || req.method === 'PUT') {
      let body = '';
      req.on('data', (chunk: any) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          syncOfficialLocalConfigFilesOnDisk(parsed);
        } catch {
          syncOfficialLocalConfigFilesOnDisk({enabled: true});
        }
        const modifications = buildGameModificationState(activeFeatures);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.statusCode = 200;
        res.end(
          JSON.stringify({
            installed: activeFeatures.aimHackSafe,
            files: activeFeatures.aimHackSafe
              ? [
                  'Application/com.dts.freefireth/Documents/localconfig.json',
                  'Application/com.dts.freefiremax/Documents/localconfig.json',
                ]
              : [],
            directories: {
              'Application/com.dts.freefireth/Documents/':
                activeFeatures.aimHackSafe ? ['localconfig.json'] : [],
              'Application/com.dts.freefiremax/Documents/':
                activeFeatures.aimHackSafe ? ['localconfig.json'] : [],
            },
            features: activeFeatures,
            modifications,
          })
        );
      });
      return;
    }

    if (req.method === 'DELETE') {
      syncOfficialLocalConfigFilesOnDisk({
        ...DEFAULT_FEATURE_CONFIG,
        enabled: false,
      });
      const modifications = buildGameModificationState(activeFeatures);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.statusCode = 200;
      res.end(
        JSON.stringify({
          installed: false,
          files: [],
          directories: {
            'Application/com.dts.freefireth/Documents/': [],
            'Application/com.dts.freefiremax/Documents/': [],
          },
          features: activeFeatures,
          modifications,
        })
      );
      return;
    }

    const modifications = buildGameModificationState(activeFeatures);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        installed: activeFeatures.aimHackSafe,
        files: activeFeatures.aimHackSafe
          ? [
              'Application/com.dts.freefireth/Documents/localconfig.json',
              'Application/com.dts.freefiremax/Documents/localconfig.json',
            ]
          : [],
        directories: {
          'Application/com.dts.freefireth/Documents/':
            activeFeatures.aimHackSafe ? ['localconfig.json'] : [],
          'Application/com.dts.freefiremax/Documents/':
            activeFeatures.aimHackSafe ? ['localconfig.json'] : [],
        },
        features: activeFeatures,
        modifications,
      })
    );
    return;
  }

  // Game Documents Directory Listing (Empty when Aimbot Legit is OFF, contains localconfig.json when ON)
  if (
    urlObj.pathname === '/Application/com.dts.freefireth/Documents' ||
    urlObj.pathname === '/Application/com.dts.freefireth/Documents/' ||
    urlObj.pathname === '/Application/com.dts.freefiremax/Documents' ||
    urlObj.pathname === '/Application/com.dts.freefiremax/Documents/' ||
    urlObj.pathname === '/com.dts.freefireth/Documents' ||
    urlObj.pathname === '/com.dts.freefireth/Documents/' ||
    urlObj.pathname === '/com.dts.freefiremax/Documents' ||
    urlObj.pathname === '/com.dts.freefiremax/Documents/'
  ) {
    const dirName = urlObj.pathname.includes('freefiremax')
      ? 'Application/com.dts.freefiremax/Documents/'
      : 'Application/com.dts.freefireth/Documents/';
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        directory: dirName,
        files: activeFeatures.aimHackSafe ? ['localconfig.json'] : [],
        modifications: buildGameModificationState(activeFeatures),
      })
    );
    return;
  }

  // Direct Game Request for Application/com.dts.freefireth/Documents/localconfig.json or Application/com.dts.freefiremax/Documents/localconfig.json
  if (
    urlObj.pathname ===
      '/Application/com.dts.freefireth/Documents/localconfig.json' ||
    urlObj.pathname ===
      '/Application/com.dts.freefiremax/Documents/localconfig.json' ||
    urlObj.pathname === '/com.dts.freefireth/Documents/localconfig.json' ||
    urlObj.pathname === '/com.dts.freefiremax/Documents/localconfig.json'
  ) {
    const isMax = urlObj.pathname.includes('freefiremax');
    const targetPath = isMax
      ? 'Application/com.dts.freefiremax/Documents/localconfig.json'
      : 'Application/com.dts.freefireth/Documents/localconfig.json';
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

    if (!activeFeatures.aimHackSafe) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.statusCode = 404;
      res.end(
        JSON.stringify({
          error: 'File not found (Documents directory is empty)',
          directory: isMax
            ? 'Application/com.dts.freefiremax/Documents/'
            : 'Application/com.dts.freefireth/Documents/',
        })
      );
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'inline; filename="localconfig.json"');
    res.setHeader('X-Target-Path', targetPath);
    res.setHeader(
      'X-FreeFire-Modifications',
      JSON.stringify(buildGameModificationState(activeFeatures))
    );
    res.statusCode = 200;
    res.end(FREEFIRE_LOCALCONFIG_RAW_JSON);
    return;
  }

  // System Runtime Bundle Info & Active Modifications Endpoint
  if (urlObj.pathname === '/api/system/runtime') {
    const coreFile = path.resolve(ROOT_DIR, 'public/drip-system-core.bin');
    let coreBundleBytes = 0;
    try {
      if (fs.existsSync(coreFile)) {
        coreBundleBytes = fs.statSync(coreFile).size;
      }
    } catch {
      coreBundleBytes = 0;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.statusCode = 200;
    res.end(
      JSON.stringify({
        ready: coreBundleBytes > 0,
        coreBundlePath: '/drip-system-core.bin',
        coreBundleBytes,
        features: activeFeatures,
        modifications: buildGameModificationState(activeFeatures),
      })
    );
    return;
  }

  // Android localConfig.json Download Endpoint
  if (
    urlObj.pathname === '/api/android/localConfig.json' ||
    urlObj.pathname === '/api/android/localconfig.json'
  ) {
    const aimHackSafe = urlObj.searchParams.has('aimhack')
      ? urlObj.searchParams.get('aimhack') === 'true'
      : activeFeatures.aimHackSafe;
    const firing = aimHackSafe
      ? urlObj.searchParams.has('firing')
        ? urlObj.searchParams.get('firing') === 'true'
        : activeFeatures.firing
      : false;
    const scoping = aimHackSafe
      ? urlObj.searchParams.has('scoping')
        ? urlObj.searchParams.get('scoping') === 'true'
        : activeFeatures.scoping
      : false;
    const aimFovEnabled = urlObj.searchParams.has('aimfov_enabled')
      ? urlObj.searchParams.get('aimfov_enabled') === 'true'
      : activeFeatures.aimFovEnabled;
    const rawFov = urlObj.searchParams.has('aimfov')
      ? Number(urlObj.searchParams.get('aimfov'))
      : activeFeatures.aimFov;
    const aimFov = Number.isNaN(rawFov)
      ? activeFeatures.aimFov
      : Math.max(31, Math.min(180, Math.round(rawFov)));
    const speedHack = urlObj.searchParams.has('speedhack')
      ? urlObj.searchParams.get('speedhack') === 'true'
      : activeFeatures.speedHack;

    const resolvedFeatures: FreeFireFeatureConfig = {
      aimHackSafe,
      firing,
      scoping,
      aimFovEnabled,
      aimFov,
      speedHack,
    };

    const androidPayload = {
      ...FREEFIRE_LOCALCONFIG_PAYLOAD,
      modifications: buildGameModificationState(resolvedFeatures),
    };

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="localConfig.json"'
    );
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.statusCode = 200;
    res.end(`${JSON.stringify(androidPayload, null, 2)}\n`);
    return;
  }

  // iOS Configuration Profile (.mobileconfig) Download (preserved for direct profile requests)
  if (
    urlObj.pathname.startsWith('/api/mobileconfig') ||
    urlObj.pathname.endsWith('.mobileconfig')
  ) {
    const params = Object.fromEntries(urlObj.searchParams.entries());
    if (urlObj.pathname.includes('in0'))
      params.server = params.server || 'India #0';
    else if (urlObj.pathname.includes('sg0'))
      params.server = params.server || 'Singapore #0';
    else if (urlObj.pathname.includes('br0'))
      params.server = params.server || 'Brazil #0';

    if (params.aimhack === undefined) {
      params.aimhack = activeFeatures.aimHackSafe ? 'true' : 'false';
    }
    if (params.firing === undefined) {
      params.firing = activeFeatures.firing ? 'true' : 'false';
    }
    if (params.scoping === undefined) {
      params.scoping = activeFeatures.scoping ? 'true' : 'false';
    }
    if (params.aimfov_enabled === undefined) {
      params.aimfov_enabled = activeFeatures.aimFovEnabled ? 'true' : 'false';
    }
    if (params.aimfov === undefined) {
      params.aimfov = String(activeFeatures.aimFov);
    }
    if (params.speedhack === undefined) {
      params.speedhack = activeFeatures.speedHack ? 'true' : 'false';
    }

    const xml = buildMobileConfigXml(params);
    res.setHeader(
      'Content-Type',
      'application/x-apple-aspen-config; charset=utf-8'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="DRIP_WIRE_PROXY.mobileconfig"'
    );
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.statusCode = 200;
    res.end(xml);
    return;
  }

  next();
};

const mobileConfigPlugin = () => ({
  name: 'drip-wire-mobileconfig',
  configureServer(server: any) {
    syncOfficialLocalConfigFilesOnDisk({
      ...DEFAULT_FEATURE_CONFIG,
      enabled: false,
    });
    getPersistedKeyExpiry();
    server.middlewares.use(handleCustomRoutes);
  },
  configurePreviewServer(server: any) {
    syncOfficialLocalConfigFilesOnDisk({
      ...DEFAULT_FEATURE_CONFIG,
      enabled: false,
    });
    getPersistedKeyExpiry();
    server.middlewares.use(handleCustomRoutes);
  },
});

export default defineConfig(() => {
  return {
    plugins: [mobileConfigPlugin(), react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(ROOT_DIR, '.'),
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      port: 3000,
      host: '0.0.0.0',
      allowedHosts: true as const,
    },
  };
});
