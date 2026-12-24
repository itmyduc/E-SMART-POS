import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const httpServer = http.createServer(app);
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '16mb' }));

app.use('/api', (req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

interface PendingBackupDownload {
  fileName: string;
  content: string;
  expiresAt: number;
}

const pendingBackupDownloads = new Map<string, PendingBackupDownload>();

function pruneExpiredBackupDownloads() {
  const now = Date.now();
  for (const [token, item] of pendingBackupDownloads.entries()) {
    if (item.expiresAt <= now) {
      pendingBackupDownloads.delete(token);
    }
  }
}

app.post('/api/backup-download', (req, res) => {
  pruneExpiredBackupDownloads();
  const { fileName, content } = req.body as {
    fileName?: unknown;
    content?: unknown;
  };

  if (typeof content !== 'string' || content.length === 0) {
    return res.status(400).json({ error: 'Thiếu nội dung tệp sao lưu JSON.' });
  }

  const rawName =
    typeof fileName === 'string' ? path.basename(fileName.trim()) : '';
  const safeName = /^[a-zA-Z0-9._-]+\.json$/.test(rawName)
    ? rawName
    : `backup_${Date.now()}.json`;

  if (pendingBackupDownloads.size >= 25) {
    const oldestKey = pendingBackupDownloads.keys().next().value;
    if (oldestKey) pendingBackupDownloads.delete(oldestKey);
  }

  const token = crypto.randomBytes(18).toString('hex');
  pendingBackupDownloads.set(token, {
    fileName: safeName,
    content,
    expiresAt: Date.now() + 2 * 60 * 1000,
  });

  return res.json({
    downloadUrl: `/api/backup-download/${token}`,
    fileName: safeName,
  });
});

app.get('/api/backup-download/:token', (req, res) => {
  pruneExpiredBackupDownloads();
  const token = String(req.params.token || '');
  const entry = pendingBackupDownloads.get(token);
  if (!entry) {
    return res
      .status(404)
      .send('Liên kết tải tệp sao lưu đã hết hạn hoặc không tồn tại.');
  }
  pendingBackupDownloads.delete(token);

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${entry.fileName}"`
  );
  res.setHeader('Cache-Control', 'no-store');
  return res.send(entry.content);
});

const keystoreDownloadAttempts = new Map<string, { count: number; resetAt: number }>();

app.get('/api/secure-keystore-download/:token', (req, res) => {
  if (req.method !== 'GET') {
    return res.status(405).send('Method Not Allowed');
  }
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');

  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const attempt = keystoreDownloadAttempts.get(clientIp);
  if (attempt && now < attempt.resetAt && attempt.count >= 5) {
    return res.status(429).send('Quá nhiều lần thử không hợp lệ. Vui lòng thử lại sau.');
  }

  const tokenFilePath = path.resolve(__dirname, 'keystore-backup/.one-time-token.json');
  const zipFilePath = path.resolve(__dirname, 'keystore-backup/e-smart-pos-keystore-backup.zip');

  if (!fs.existsSync(tokenFilePath) || !fs.existsSync(zipFilePath)) {
    return res.status(404).send('Liên kết tải dùng một lần không tồn tại hoặc đã tự hủy.');
  }

  let meta: { tokenHash?: string; expiresAt?: number; fileName?: string };
  try {
    meta = JSON.parse(fs.readFileSync(tokenFilePath, 'utf-8'));
  } catch {
    return res.status(404).send('Liên kết tải dùng một lần không hợp lệ.');
  }

  if (
    typeof meta.tokenHash !== 'string' ||
    !/^[a-f0-9]{64}$/.test(meta.tokenHash) ||
    typeof meta.expiresAt !== 'number' ||
    now > meta.expiresAt
  ) {
    try {
      fs.unlinkSync(tokenFilePath);
    } catch {
      // Ignore cleanup errors
    }
    return res.status(410).send('Liên kết tải dùng một lần đã hết hạn và đã tự hủy.');
  }

  const providedToken = String(req.params.token || '').trim();
  const providedHash = crypto.createHash('sha256').update(providedToken).digest('hex');
  const match =
    /^[a-f0-9]{64}$/.test(providedToken) &&
    crypto.timingSafeEqual(
      Buffer.from(providedHash, 'hex'),
      Buffer.from(meta.tokenHash, 'hex')
    );

  if (!match) {
    const nextCount = attempt && now < attempt.resetAt ? attempt.count + 1 : 1;
    keystoreDownloadAttempts.set(clientIp, {
      count: nextCount,
      resetAt: attempt && now < attempt.resetAt ? attempt.resetAt : now + 15 * 60 * 1000,
    });
    return res.status(403).send('Mã xác thực không hợp lệ.');
  }

  // Synchronously destroy the one-time token BEFORE streaming so concurrent requests cannot reuse it.
  try {
    fs.unlinkSync(tokenFilePath);
  } catch {
    return res.status(409).send('Liên kết này đã được sử dụng.');
  }
  keystoreDownloadAttempts.delete(clientIp);

  const safeDownloadName =
    typeof meta.fileName === 'string' && /^[a-zA-Z0-9._-]+\.zip$/.test(meta.fileName)
      ? meta.fileName
      : 'e-smart-pos-keystore-backup.zip';

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeDownloadName}"`
  );
  return res.sendFile(zipFilePath);
});

function findBundledApkPath(): string | null {
  const candidates = [
    path.resolve(__dirname, 'public/downloads/xanh-sm-pos-k57.apk'),
    path.resolve(__dirname, 'dist/downloads/xanh-sm-pos-k57.apk'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

app.get('/downloads/xanh-sm-pos-k57.apk', (_req, res, next) => {
  const apkPath = findBundledApkPath();
  if (!apkPath) {
    return next();
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="xanh-sm-pos-k57.apk"'
  );
  return res.sendFile(apkPath);
});

function findReleaseApkPath(): string | null {
  const candidates = [
    path.resolve(__dirname, 'public/downloads/e-smart-pos-release.apk'),
    path.resolve(__dirname, 'dist/downloads/e-smart-pos-release.apk'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || findBundledApkPath();
}

app.get('/downloads/e-smart-pos-release.apk', (_req, res, next) => {
  const apkPath = findReleaseApkPath();
  if (!apkPath) {
    return next();
  }
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="e-smart-pos-release.apk"'
  );
  return res.sendFile(apkPath);
});

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

app.get('/changelog.json', (_req, res, next) => {
  const candidates = [
    path.resolve(__dirname, 'public/changelog.json'),
    path.resolve(__dirname, 'dist/changelog.json'),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) return next();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  return res.sendFile(filePath);
});

app.get('/release-info.json', (_req, res, next) => {
  const candidates = [
    path.resolve(__dirname, 'public/release-info.json'),
    path.resolve(__dirname, 'dist/release-info.json'),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) return next();
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  return res.sendFile(filePath);
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/extract-receipt', async (req, res) => {
  try {
    if (!ai) {
      return res.status(503).json({
        error: 'Chưa cấu hình GEMINI_API_KEY trên máy chủ để nhận diện ảnh bằng AI.',
      });
    }

    const { imageBase64, mimeType } = req.body as {
      imageBase64?: string;
      mimeType?: string;
    };

    if (!imageBase64 || typeof imageBase64 !== 'string') {
      return res.status(400).json({ error: 'Thiếu dữ liệu hình ảnh.' });
    }

    const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
    const safeMime =
      typeof mimeType === 'string' && mimeType.startsWith('image/')
        ? mimeType
        : 'image/jpeg';

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      system_instruction:
        'Bạn là bộ trích xuất thông tin biên lai cuốc xe công nghệ Việt Nam (đặc biệt là Xanh SM / GSM). ' +
        'Hãy đọc chính xác thông tin từ ảnh chụp màn hình chuyến đi hoặc ảnh biên lai, giữ nguyên định dạng tiền VNĐ (ví dụ "45.000đ") và quãng đường (ví dụ "3.2km"). ' +
        'Nếu trường nào không nhìn thấy rõ trong ảnh, trả về chuỗi rỗng "" (riêng các khoản tiền không có thì trả về "0đ"). ' +
        'Bỏ chữ ", Việt Nam" ở cuối địa chỉ nếu có.',
      input: [
        {
          type: 'image',
          mime_type: safeMime,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: 'Hãy trích xuất toàn bộ thông tin cuốc xe từ hình ảnh này thành JSON chuẩn để in biên lai K57.',
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            driver_name: { type: 'string', description: 'Tên tài xế' },
            vehicle_license_plate: { type: 'string', description: 'Biển số xe' },
            order_id: { type: 'string', description: 'Mã chuyến đi / mã đơn hàng' },
            pickup: { type: 'string', description: 'Địa chỉ điểm đón' },
            dropoff: { type: 'string', description: 'Địa chỉ điểm trả' },
            distance_display: { type: 'string', description: 'Quãng đường, ví dụ 4.5km' },
            base_fee_display: { type: 'string', description: 'Cước phí cơ bản, ví dụ 50.000đ' },
            addons_fee_display: { type: 'string', description: 'Phí dịch vụ thêm, ví dụ 0đ' },
            surcharge_fee_display: { type: 'string', description: 'Phụ phí, ví dụ 0đ' },
            discount_display: { type: 'string', description: 'Giảm giá, ví dụ 0đ' },
            total_pay_display: { type: 'string', description: 'Tổng tiền thanh toán, ví dụ 50.000đ' },
          },
          required: [
            'driver_name',
            'vehicle_license_plate',
            'order_id',
            'pickup',
            'dropoff',
            'distance_display',
            'base_fee_display',
            'addons_fee_display',
            'surcharge_fee_display',
            'discount_display',
            'total_pay_display',
          ],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return res.status(502).json({ error: 'AI không trả về dữ liệu biên lai.' });
    }

    const parsed = JSON.parse(rawText);
    return res.json({ receipt: parsed });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Lỗi trích xuất ảnh';
    return res.status(500).json({ error: `Không thể phân tích ảnh: ${message}` });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  let vite: { middlewares: express.RequestHandler; close: () => Promise<void> } | null = null;

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down server...`);
    const forceTimer = setTimeout(() => process.exit(0), 2000);
    forceTimer.unref();
    httpServer.closeAllConnections?.();
    httpServer.close(async () => {
      try {
        await vite?.close();
      } catch {
        // Ignore close errors during shutdown
      }
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  const maxAttempts = 5;
  let attempt = 0;

  const listen = () => {
    attempt += 1;
    httpServer.listen(PORT, '0.0.0.0', () => {
      console.log(`Server listening on http://0.0.0.0:${PORT}`);
    });
  };

  httpServer.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && attempt < maxAttempts && !shuttingDown) {
      console.warn(
        `Port ${PORT} busy (attempt ${attempt}/${maxAttempts}), retrying...`
      );
      setTimeout(listen, 500);
      return;
    }
    console.error(`Server failed to start on port ${PORT}:`, err.message);
    process.exit(1);
  });

  listen();
}

startServer();
