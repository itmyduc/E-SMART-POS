import { DriverProfile, PaperWidth, ReceiptData } from '../types/receipt';
import {
  RECEIPT_LOGO_SPEC,
  ReceiptLogoVariant,
  loadReceiptLogoImage,
  rasterizeOriginalToThermalCanvas,
} from './brandLogo';
import {
  PaymentQrProfile,
  formatAccountDisplay,
  generateVietQRCanvas,
  parseVndAmount,
} from './vietqr';

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = (text || '---').split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (ctx.measureText(word).width > maxWidth) {
      if (current) {
        lines.push(current);
        current = '';
      }
      let chunk = '';
      for (const ch of word) {
        if (ctx.measureText(chunk + ch).width > maxWidth) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      current = chunk;
      continue;
    }

    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['---'];
}

export async function renderReceiptToCanvas(
  receipt: ReceiptData,
  profile: DriverProfile,
  paperWidth: PaperWidth = '58mm',
  paymentProfile?: PaymentQrProfile,
  logoVariant: ReceiptLogoVariant = 'logo_thermal'
): Promise<HTMLCanvasElement> {
  const width = paperWidth === '80mm' ? 576 : 384;
  const padX = paperWidth === '80mm' ? 18 : 10;
  const contentW = width - padX * 2;
  const scale = paperWidth === '80mm' ? 1.32 : 1;

  const fontSmall = Math.round(18 * scale);
  const fontNormal = Math.round(20 * scale);
  const fontBold = Math.round(23 * scale);

  let logoImg = await loadReceiptLogoImage(logoVariant);
  let fallbackThermalCanvas: HTMLCanvasElement | null = null;
  if (!logoImg && logoVariant === 'logo_thermal') {
    const orig = await loadReceiptLogoImage('logo_original');
    if (orig && orig.naturalWidth > 0) {
      logoImg = orig;
      const ratio =
        paperWidth === '80mm'
          ? RECEIPT_LOGO_SPEC.widthRatio80
          : RECEIPT_LOGO_SPEC.widthRatio58;
      const w = Math.round(width * ratio);
      const h = Math.round(w * (orig.naturalHeight / orig.naturalWidth));
      fallbackThermalCanvas = rasterizeOriginalToThermalCanvas(orig, w, h);
    }
  }
  const logoRatio =
    paperWidth === '80mm'
      ? RECEIPT_LOGO_SPEC.widthRatio80
      : RECEIPT_LOGO_SPEC.widthRatio58;
  const logoDrawW = Math.round(width * logoRatio);
  const logoAspect =
    logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0
      ? logoImg.naturalHeight / logoImg.naturalWidth
      : RECEIPT_LOGO_SPEC.naturalHeight / RECEIPT_LOGO_SPEC.naturalWidth;
  const logoDrawH = Math.round(logoDrawW * logoAspect);
  const logoPadTop = Math.round(14 * scale);
  const logoPadBottom = Math.round(12 * scale);

  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = width;
  measureCanvas.height = 100;
  const mctx = measureCanvas.getContext('2d')!;

  const companyText = profile.companyName || 'CÔNG TY CỔ PHẦN DI CHUYỂN XANH VÀ THÔNG MINH GSM';
  mctx.font = `bold ${fontSmall}px sans-serif`;
  const companyLines = wrapCanvasText(mctx, companyText, contentW);

  mctx.font = `${fontSmall}px sans-serif`;
  const pickupLines = wrapCanvasText(mctx, receipt.pickup || '---', contentW);
  const dropoffLines = wrapCanvasText(mctx, receipt.dropoff || '---', contentW);
  const orderLines = wrapCanvasText(mctx, receipt.order_id || '---', contentW);

  const footerText =
    'I AGREE TO PAY THE ABOVE TOTAL AMOUNT ACCORDING TO CARD ISSUER AGREEMENT / TÔI ĐỒNG Ý THANH TOÁN TỔNG SỐ TIỀN TRÊN HÓA ĐƠN';
  const footerLines = wrapCanvasText(mctx, footerText, contentW);

  const lhSmall = Math.round(24 * scale);
  const lhRow = Math.round(28 * scale);

  const qrBlockHeight = paymentProfile?.includeQrOnReceipt
    ? Math.round(310 * scale)
    : 0;

  const estimatedHeight =
    logoPadTop +
    logoDrawH +
    logoPadBottom +
    Math.round(80 * scale) +
    companyLines.length * lhSmall +
    lhSmall * 2 +
    lhRow * 10 +
    orderLines.length * lhSmall +
    pickupLines.length * lhSmall +
    dropoffLines.length * lhSmall +
    footerLines.length * lhSmall +
    qrBlockHeight +
    Math.round(200 * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = estimatedHeight;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, estimatedHeight);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'top';

  let y = logoPadTop;

  // Centered V XANH SM logo:
  // - 'logo_thermal': crisp 1-bit monochrome bitmap unified across print, export & share
  // - 'logo_original': untouched full-color brand logo (reserved for on-screen preview)
  if (fallbackThermalCanvas) {
    const logoX = Math.round((width - logoDrawW) / 2);
    ctx.drawImage(fallbackThermalCanvas, logoX, y, logoDrawW, logoDrawH);
    y += logoDrawH + logoPadBottom;
  } else if (logoImg && logoImg.naturalWidth > 0) {
    const logoX = Math.round((width - logoDrawW) / 2);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(logoImg, logoX, y, logoDrawW, logoDrawH);
    ctx.restore();
    y += logoDrawH + logoPadBottom;
  } else {
    ctx.font = `italic bold ${Math.round(34 * scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('XANH SM', width / 2, y);
    y += Math.round(44 * scale) + logoPadBottom;
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#000000';

  ctx.font = `bold ${fontSmall}px sans-serif`;
  for (const line of companyLines) {
    ctx.fillText(line, width / 2, y);
    y += lhSmall;
  }
  y += Math.round(4 * scale);

  ctx.font = `${Math.round(16 * scale)}px sans-serif`;
  ctx.fillText(`Hotline: ${profile.hotline} | ${profile.email}`, width / 2, y);
  y += lhSmall + Math.round(6 * scale);

  const drawDottedLine = () => {
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#000000';
    ctx.moveTo(padX, y + 6);
    ctx.lineTo(width - padX, y + 6);
    ctx.stroke();
    ctx.restore();
    y += Math.round(18 * scale);
  };

  const drawRow = (label: string, value: string, bold = false) => {
    const fSize = bold ? fontBold : fontNormal;
    ctx.font = `${bold ? 'bold ' : ''}${fSize}px sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(label, padX, y);
    ctx.textAlign = 'right';
    ctx.fillText(value || '---', width - padX, y);
    y += lhRow + (bold ? 4 : 0);
  };

  drawDottedLine();
  drawRow('Driver name/Tài xế', receipt.driver_name || '---');
  drawRow('Plate number/Biển số', receipt.vehicle_license_plate || '---');
  drawDottedLine();

  drawRow('Date time/Ngày in', receipt.printed_at);
  ctx.textAlign = 'left';
  ctx.font = `${fontSmall}px sans-serif`;
  ctx.fillText('Mã chuyến đi', padX, y);
  y += lhSmall;
  for (const line of orderLines) {
    ctx.fillText(line, padX, y);
    y += lhSmall;
  }

  drawDottedLine();

  ctx.textAlign = 'left';
  ctx.font = `bold ${fontSmall}px sans-serif`;
  ctx.fillText('Pick Up/Điểm đón:', padX, y);
  y += lhSmall;
  ctx.font = `${fontSmall}px sans-serif`;
  for (const line of pickupLines) {
    ctx.fillText(line, padX, y);
    y += lhSmall;
  }

  y += Math.round(6 * scale);
  ctx.font = `bold ${fontSmall}px sans-serif`;
  ctx.fillText('Drop Off/Điểm trả:', padX, y);
  y += lhSmall;
  ctx.font = `${fontSmall}px sans-serif`;
  for (const line of dropoffLines) {
    ctx.fillText(line, padX, y);
    y += lhSmall;
  }

  drawDottedLine();

  drawRow('Distance/Quãng đường', receipt.distance_display || '0km');
  drawRow('Fee/Phí', receipt.base_fee_display || '0đ');
  drawRow('Addon fee/Dịch vụ thêm', receipt.addons_fee_display || '0đ');
  drawRow('Surcharge/Phụ phí', receipt.surcharge_fee_display || '0đ');
  drawRow('Discount/Giảm giá', receipt.discount_display || '0đ');

  y += Math.round(6 * scale);
  drawRow('Total/Tổng tiền', receipt.total_pay_display || '0đ', true);
  drawDottedLine();

  ctx.textAlign = 'center';
  ctx.font = `${Math.round(15 * scale)}px sans-serif`;
  for (const line of footerLines) {
    ctx.fillText(line, width / 2, y);
    y += Math.round(20 * scale);
  }
  y += Math.round(6 * scale);
  ctx.font = `bold ${Math.round(16 * scale)}px sans-serif`;
  ctx.fillText('NO REFUND / KHÔNG HOÀN TIỀN', width / 2, y);
  y += Math.round(28 * scale);

  if (paymentProfile?.includeQrOnReceipt) {
    drawDottedLine();
    ctx.textAlign = 'center';
    ctx.font = `bold ${fontSmall}px sans-serif`;
    ctx.fillText('QUÉT MÃ THANH TOÁN VIETQR', width / 2, y);
    y += lhSmall;

    const qrSize = Math.round(210 * scale);
    const amountNum = parseVndAmount(receipt.total_pay_display);
    const qrCanvas = await generateVietQRCanvas(
      {
        bankBin: paymentProfile.bankBin,
        accountNumber: paymentProfile.accountNumber,
        amount: amountNum,
        note:
          receipt.order_id && receipt.order_id !== '---'
            ? `TT ${receipt.order_id}`
            : 'Thanh toan cuoc xe',
      },
      qrSize
    );
    ctx.drawImage(qrCanvas, Math.round((width - qrSize) / 2), y, qrSize, qrSize);
    y += qrSize + Math.round(8 * scale);

    ctx.font = `bold ${Math.round(15 * scale)}px sans-serif`;
    ctx.fillText(
      `${paymentProfile.bankName} · ${formatAccountDisplay(paymentProfile.accountNumber)}`,
      width / 2,
      y
    );
    y += Math.round(20 * scale);
    ctx.font = `${Math.round(15 * scale)}px sans-serif`;
    ctx.fillText(paymentProfile.accountHolder, width / 2, y);
    y += Math.round(24 * scale);
  }

  y += Math.round(24 * scale);

  // Crop canvas tightly to actual rendered height
  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = width;
  finalCanvas.height = y;
  const fctx = finalCanvas.getContext('2d')!;
  fctx.drawImage(canvas, 0, 0, width, y, 0, 0, width, y);

  return finalCanvas;
}

/**
 * Encodes an HTMLCanvasElement into ESC/POS GS v 0 raster graphics + paper feed + cut.
 * Ensures 100% sharp Vietnamese printing on all K57/K80 thermal printers.
 */
export function canvasToEscPosRaster(canvas: HTMLCanvasElement): Uint8Array {
  const ctx = canvas.getContext('2d')!;
  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height).data;
  const widthBytes = Math.ceil(width / 8);

  const header = [
    0x1b, 0x40, // ESC @ initialize printer
    0x1d, 0x76, 0x30, 0x00, // GS v 0 m=0 (normal)
    widthBytes & 0xff,
    (widthBytes >> 8) & 0xff,
    height & 0xff,
    (height >> 8) & 0xff,
  ];

  const raster = new Uint8Array(widthBytes * height);
  for (let y = 0; y < height; y++) {
    for (let xByte = 0; xByte < widthBytes; xByte++) {
      let byteVal = 0;
      for (let bit = 0; bit < 8; bit++) {
        const x = xByte * 8 + bit;
        if (x < width) {
          const idx = (y * width + x) * 4;
          const alpha = imgData[idx + 3];
          if (alpha < 128) continue;
          const lum =
            0.299 * imgData[idx] +
            0.587 * imgData[idx + 1] +
            0.114 * imgData[idx + 2];
          if (lum < 155) {
            byteVal |= 1 << (7 - bit);
          }
        }
      }
      raster[y * widthBytes + xByte] = byteVal;
    }
  }

  // Feed 3 lines & partial cut (GS V 66 0)
  const footer = [0x1b, 0x64, 0x04, 0x1d, 0x56, 0x42, 0x00];

  const out = new Uint8Array(header.length + raster.length + footer.length);
  out.set(header, 0);
  out.set(raster, header.length);
  out.set(footer, header.length + raster.length);
  return out;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export async function launchRawBTIntent(
  receipt: ReceiptData,
  profile: DriverProfile,
  paperWidth: PaperWidth,
  paymentProfile?: PaymentQrProfile
): Promise<void> {
  const canvas = await renderReceiptToCanvas(
    receipt,
    profile,
    paperWidth,
    paymentProfile,
    'logo_thermal'
  );
  const escPosBytes = canvasToEscPosRaster(canvas);
  const base64 = uint8ToBase64(escPosBytes);
  const rawbtUri = `rawbt:base64,${base64}`;
  window.location.href = rawbtUri;
}

export async function renderReceiptPNGBlob(
  receipt: ReceiptData,
  profile: DriverProfile,
  paperWidth: PaperWidth,
  paymentProfile?: PaymentQrProfile,
  logoVariant: ReceiptLogoVariant = 'logo_thermal'
): Promise<{ blob: Blob; fileName: string }> {
  const canvas = await renderReceiptToCanvas(
    receipt,
    profile,
    paperWidth,
    paymentProfile,
    logoVariant
  );
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Không thể xuất ảnh PNG từ biên lai.'));
      },
      'image/png'
    );
  });
  const safeOrder = (receipt.order_id || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 32);
  const fileName = `hoa-don-xanh-sm-${safeOrder || Date.now()}.png`;
  return { blob, fileName };
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export interface AndroidPosBridgeInterface {
  hasStoragePermission?: () => boolean;
  requestStoragePermission?: () => boolean;
  openAppSettings?: () => void;
  getPersistedSafDirectory?: () => string;
  getSafFolderStatus?: () => string;
  verifySafFolderAccess?: () => string;
  openSafDirectoryPicker?: () => boolean;
  saveJsonToSafBackup?: (fileName: string, jsonContent: string) => string;
  listSafBackupJsonFiles?: () => string;
  deleteSafBackupFile?: (fileName: string) => boolean;
  saveBlobToSafImage?: (
    base64Data: string,
    fileName: string,
    mimeType: string
  ) => string;
  deleteSafImage?: (fileNameOrUri: string) => Promise<boolean> | boolean;
  saveFileToDevice?: (
    base64: string,
    fileName: string,
    mimeType: string,
    subfolder: string
  ) => string;
  savePngToDevice?: (base64: string, fileName: string) => string;
  savePngBase64?: (base64: string, fileName: string) => boolean;
  shareFileWithStatus?: (
    base64: string,
    fileName: string,
    mimeType: string,
    channel: string,
    title: string,
    text: string
  ) => string;
  sharePngBase64?: (
    base64: string,
    fileName: string,
    channel: string,
    title: string,
    text: string
  ) => boolean;
  getInstalledAppVersionInfo?: () => string;
  canRequestPackageInstalls?: () => boolean;
  openInstallUnknownAppsSettings?: () => void;
  startApkDownload?: (downloadUrl: string, fileName: string) => string;
  cancelApkDownload?: () => void;
  installDownloadedApk?: (fileName: string) => string;
  startGoogleDriveOAuth?: (nonce: string) => string;
  cancelGoogleDriveOAuth?: () => void;
}

export function getAndroidBridge(): AndroidPosBridgeInterface | undefined {
  return (window as Window & { AndroidPosBridge?: AndroidPosBridgeInterface })
    .AndroidPosBridge;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh.'));
    reader.readAsDataURL(blob);
  });
}

export async function downloadReceiptPNG(
  receipt: ReceiptData,
  profile: DriverProfile,
  paperWidth: PaperWidth,
  paymentProfile?: PaymentQrProfile,
  logoVariant: ReceiptLogoVariant = 'logo_thermal'
): Promise<{ message: string }> {
  const { blob, fileName } = await renderReceiptPNGBlob(
    receipt,
    profile,
    paperWidth,
    paymentProfile,
    logoVariant
  );
  const bridge = getAndroidBridge();

  if (bridge) {
    const base64 = await blobToBase64(blob);

    if (bridge.saveFileToDevice) {
      const result =
        bridge.saveFileToDevice(base64, fileName, 'image/png', 'E-SMART_POS') ||
        '';
      if (result.startsWith('OK:')) {
        const savedLocation = result.slice(3).trim();
        return {
          message: `Đã lưu hình hóa đơn vào bộ nhớ máy (${savedLocation}).`,
        };
      }
      if (result === 'PERMISSION_REQUIRED') {
        throw new Error(
          'Ứng dụng vừa gửi yêu cầu cấp quyền bộ nhớ máy. Vui lòng chọn "Cho phép" rồi nhấn Lưu ảnh PNG lại.'
        );
      }
      if (result.startsWith('ERR:')) {
        throw new Error(
          `Không thể lưu hóa đơn vào bộ nhớ máy: ${result.slice(4)}`
        );
      }
    }

    if (bridge.savePngToDevice) {
      const result = bridge.savePngToDevice(base64, fileName) || '';
      if (result.startsWith('OK:')) {
        const savedLocation = result.slice(3).trim();
        return {
          message: `Đã lưu hình hóa đơn vào bộ nhớ máy (${savedLocation}).`,
        };
      }
      if (result === 'PERMISSION_REQUIRED') {
        throw new Error(
          'Ứng dụng vừa gửi yêu cầu cấp quyền bộ nhớ máy. Vui lòng chọn "Cho phép" rồi nhấn Lưu ảnh PNG lại.'
        );
      }
      if (result.startsWith('ERR:')) {
        throw new Error(
          `Không thể lưu hóa đơn vào bộ nhớ máy: ${result.slice(4)}`
        );
      }
    }

    if (bridge.savePngBase64) {
      if (bridge.savePngBase64(base64, fileName)) {
        return {
          message: `Đã lưu hình hóa đơn (${fileName}) vào bộ nhớ máy.`,
        };
      }
      throw new Error(
        `Không thể lưu hình hóa đơn (${fileName}) vào bộ nhớ máy Android.`
      );
    }
  }

  triggerBlobDownload(blob, fileName);
  return {
    message: `Đã tải hình hóa đơn (${fileName}) vào thư mục Tải xuống (Downloads) của máy.`,
  };
}

export type ShareTargetChannel = 'zalo' | 'mail';

export async function shareReceiptImage(
  channel: ShareTargetChannel,
  receipt: ReceiptData,
  profile: DriverProfile,
  paperWidth: PaperWidth,
  paymentProfile?: PaymentQrProfile
): Promise<{ cancelled?: boolean; message: string }> {
  const { blob, fileName } = await renderReceiptPNGBlob(
    receipt,
    profile,
    paperWidth,
    paymentProfile,
    'logo_thermal'
  );
  const file = new File([blob], fileName, { type: 'image/png' });
  const title = 'Hoá đơn Xanh SM';
  const summaryTitleLine =
    receipt.order_id && receipt.order_id !== '---'
      ? `Hoá đơn Xanh SM #${receipt.order_id}`
      : 'Hoá đơn Xanh SM';
  const summaryLines = [
    summaryTitleLine,
    'Ứng dụng: Xanh SM Premium',
    `Thời gian: ${receipt.printed_at}`,
    `Điểm đón: ${receipt.pickup || '---'}`,
    `Điểm trả: ${receipt.dropoff || '---'}`,
    `Quãng đường: ${receipt.distance_display || '0km'}`,
    `Tổng tiền: ${receipt.total_pay_display || '0đ'}`,
  ];
  const text = summaryLines.join('\n');

  const bridge = getAndroidBridge();
  if (bridge) {
    const base64 = await blobToBase64(blob);

    if (bridge.shareFileWithStatus) {
      const status =
        bridge.shareFileWithStatus(
          base64,
          fileName,
          'image/png',
          channel,
          title,
          text
        ) || '';
      if (status === 'OK') {
        return {
          message:
            channel === 'zalo'
              ? 'Đã mở Zalo / trình chia sẻ Android kèm hình hóa đơn.'
              : 'Đã mở trình chia sẻ / Email Android kèm hình hóa đơn.',
        };
      }
      if (status.startsWith('ERR:')) {
        throw new Error(
          `Không thể chia sẻ hóa đơn trên Android: ${status.slice(4)}`
        );
      }
    }

    if (bridge.sharePngBase64) {
      const ok = bridge.sharePngBase64(base64, fileName, channel, title, text);
      if (ok) {
        return {
          message:
            channel === 'zalo'
              ? 'Đã mở Zalo / trình chia sẻ Android kèm hình hóa đơn.'
              : 'Đã mở trình chia sẻ / Email Android kèm hình hóa đơn.',
        };
      }
      throw new Error(
        'Không thể mở ứng dụng chia sẻ trên Android. Hãy kiểm tra thiết bị đã cài Zalo, Email hoặc ứng dụng nhận tệp.'
      );
    }
  }

  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
    share?: (data?: ShareData) => Promise<void>;
  };

  if (typeof nav.share === 'function') {
    const canShareFiles =
      typeof nav.canShare === 'function' ? nav.canShare({ files: [file] }) : true;
    if (canShareFiles) {
      try {
        await nav.share({
          title,
          text,
          files: [file],
        });
        return {
          message:
            channel === 'zalo'
              ? 'Đã mở bảng chia sẻ — chọn Zalo để gửi hình hóa đơn.'
              : 'Đã mở bảng chia sẻ — chọn ứng dụng Email để gửi hình hóa đơn.',
        };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return { cancelled: true, message: '' };
        }
      }
    }
  }

  if (channel === 'zalo') {
    if (
      typeof ClipboardItem !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.write === 'function'
    ) {
      try {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': blob }),
        ]);
        return {
          message:
            'Đã sao chép ảnh hóa đơn vào bộ nhớ tạm — mở Zalo và nhấn Dán (Ctrl+V) để gửi ngay.',
        };
      } catch {
        // Fall through to PNG download if clipboard write is blocked
      }
    }
    triggerBlobDownload(blob, fileName);
    return {
      message: `Đã tải ảnh hóa đơn (${fileName}) xuống máy để bạn gửi qua Zalo.`,
    };
  }

  // Fallback for Mail on desktop/browsers without Web Share file attachment
  triggerBlobDownload(blob, fileName);
  const subject = encodeURIComponent(title);
  const body = encodeURIComponent(
    `${text}\n\n(Ảnh hóa đơn "${fileName}" đã được tải xuống thiết bị để đính kèm vào email này.)`
  );
  const mailLink = document.createElement('a');
  mailLink.href = `mailto:?subject=${subject}&body=${body}`;
  document.body.appendChild(mailLink);
  mailLink.click();
  document.body.removeChild(mailLink);

  return {
    message: `Đã tải ảnh hóa đơn (${fileName}) và mở trình soạn Email — hãy đính kèm ảnh vừa tải để gửi.`,
  };
}

interface BluetoothNavigator extends Navigator {
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      optionalServices?: string[];
    }) => Promise<{
      gatt?: {
        connect: () => Promise<{
          getPrimaryServices: () => Promise<
            Array<{
              getCharacteristics: () => Promise<
                Array<{
                  properties: { write?: boolean; writeWithoutResponse?: boolean };
                  writeValue?: (data: BufferSource) => Promise<void>;
                  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
                }>
              >;
            }>
          >;
        }>;
      };
    }>;
  };
}

export async function printViaWebBluetooth(
  receipt: ReceiptData,
  profile: DriverProfile,
  paperWidth: PaperWidth,
  paymentProfile?: PaymentQrProfile
): Promise<void> {
  const nav = navigator as BluetoothNavigator;
  if (!nav.bluetooth) {
    throw new Error(
      'Trình duyệt này không hỗ trợ Web Bluetooth. Trên Android hãy dùng Google Chrome hoặc chọn In qua RawBT.'
    );
  }

  const device = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: [
      '000018f0-0000-1000-8000-00805f9b34fb',
      'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
      '49535343-fe7d-4ae5-8fa9-9fafd205e455',
      '0000ff00-0000-1000-8000-00805f9b34fb',
    ],
  });

  if (!device.gatt) {
    throw new Error('Không tìm thấy dịch vụ GATT trên thiết bị Bluetooth đã chọn.');
  }

  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();

  let writableChar: {
    properties: { write?: boolean; writeWithoutResponse?: boolean };
    writeValue?: (data: BufferSource) => Promise<void>;
    writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
  } | null = null;

  for (const service of services) {
    const chars = await service.getCharacteristics();
    for (const c of chars) {
      if (c.properties.writeWithoutResponse || c.properties.write) {
        writableChar = c;
        break;
      }
    }
    if (writableChar) break;
  }

  if (!writableChar) {
    throw new Error('Không tìm thấy kênh ghi dữ liệu in trên máy in Bluetooth này.');
  }

  const canvas = await renderReceiptToCanvas(
    receipt,
    profile,
    paperWidth,
    paymentProfile,
    'logo_thermal'
  );
  const escPosBytes = canvasToEscPosRaster(canvas);
  const chunkSize = 100;

  for (let offset = 0; offset < escPosBytes.length; offset += chunkSize) {
    const chunk = escPosBytes.slice(offset, offset + chunkSize);
    if (writableChar.writeValueWithoutResponse) {
      await writableChar.writeValueWithoutResponse(chunk);
    } else if (writableChar.writeValue) {
      await writableChar.writeValue(chunk);
    }
    await new Promise((r) => setTimeout(r, 18));
  }
}
