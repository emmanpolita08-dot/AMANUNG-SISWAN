// ID scanning helpers: the list of accepted IDs, image preparation,
// PhilSys QR decoding and passport MRZ reading. Everything runs in the browser.

// Basic valid Philippine IDs a user can pick before scanning.
// method: 'qr'  -> read the card's QR code first (instant), OCR as fallback
//         'mrz' -> read the machine-readable lines at the bottom, OCR as fallback
//         'ocr' -> read the printed text
export const ID_TYPES = [
  { id: 'philsys', name: 'National ID (PhilSys card)', issuer: 'PSA', method: 'qr', hint: 'Photograph the front of the card with the QR code clear and in focus.' },
  { id: 'ephilid', name: 'ePhilID (printed / digital National ID)', issuer: 'PSA', method: 'qr', hint: 'Use the printed paper ID or a screenshot from the eGovPH app. Keep the QR code sharp.' },
  { id: 'drivers', name: "Driver's License", issuer: 'LTO', method: 'ocr', hint: 'Photograph the front side with the name and birthdate visible.' },
  { id: 'passport', name: 'Philippine Passport', issuer: 'DFA', method: 'mrz', hint: 'Open the photo page. Keep the two lines of <<< at the bottom sharp.' },
  { id: 'umid', name: 'UMID (SSS / GSIS)', issuer: 'SSS / GSIS', method: 'ocr', hint: 'Photograph the front side of the card.' },
  { id: 'prc', name: 'PRC ID', issuer: 'PRC', method: 'ocr', hint: 'Photograph the front side of the card.' },
  { id: 'postal', name: 'Postal ID', issuer: 'PHLPost', method: 'ocr', hint: 'Photograph the front side of the card.' },
  { id: 'voters', name: "Voter's ID / Certification", issuer: 'COMELEC', method: 'ocr', hint: 'Make sure the name and birthdate lines are in focus.' },
  { id: 'senior', name: 'Senior Citizen ID', issuer: 'OSCA / LGU', method: 'ocr', hint: 'Photograph the front side of the card.' },
  { id: 'student', name: 'School / Student ID', issuer: 'School', method: 'ocr', hint: 'Some school IDs have no birthdate. Fill in missing fields by hand.' },
  { id: 'philhealth', name: 'PhilHealth ID', issuer: 'PhilHealth', method: 'ocr', hint: 'Photograph the front side of the card.' },
  { id: 'tin', name: 'TIN ID', issuer: 'BIR', method: 'ocr', hint: 'Photograph the front side of the card.' },
  { id: 'barangay', name: 'Barangay ID', issuer: 'Barangay', method: 'ocr', hint: 'Make sure the name, birthdate and address are in focus.' },
];

export const getIDType = (id) => ID_TYPES.find((type) => type.id === id) || null;

// Downscale and convert to high-contrast grayscale. Smaller images make OCR much faster.
export async function prepareIDImage(file, maxDimension = 1800) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) {
    bitmap.close();
    throw new Error('Canvas is not available.');
  }
  context.filter = 'grayscale(1) contrast(1.25)';
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  context.filter = 'none';
  bitmap.close();
  return canvas;
}

export function cropCanvas(source, { top = 0, height = 1 }) {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = Math.round(source.height * height);
  canvas.getContext('2d').drawImage(source, 0, Math.round(source.height * top), source.width, canvas.height, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// ---------- QR (PhilSys) ----------

export async function decodeQRCode(file) {
  if ('BarcodeDetector' in window) {
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats?.();
      if (!formats || formats.includes('qr_code')) {
        const bitmap = await createImageBitmap(file);
        const [result] = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(bitmap);
        bitmap.close();
        if (result?.rawValue) return result.rawValue;
      }
    } catch {
      // Fall through to jsQR.
    }
  }

  const { default: jsQR } = await import('jsqr');
  const bitmap = await createImageBitmap(file);
  try {
    // Dense QR codes (the PhilSys card's holds a signature) in phone photos are often soft or
    // low-contrast, so try a few sizes, each as-is and with boosted contrast. Most photos read
    // on the first or second try.
    for (const maxDimension of [1000, 1600, 800, 2000, 1300]) {
      for (const filter of ['grayscale(1) contrast(3)', 'none', 'grayscale(1) contrast(1.6)']) {
        const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.filter = filter;
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(data, width, height, { inversionAttempts: 'dontInvert' });
        if (code?.data) return code.data;
      }
    }
    return '';
  } finally {
    bitmap.close();
  }
}

// Single quick attempt on a canvas, used for live camera frames.
let jsQRModulePromise = null;
let qrFrameCount = 0;
export async function decodeQRFromCanvas(canvas) {
  if ('BarcodeDetector' in window) {
    try {
      const [result] = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(canvas);
      return result?.rawValue || '';
    } catch {
      // Fall through to jsQR.
    }
  }
  jsQRModulePromise ||= import('jsqr');
  const { default: jsQR } = await jsQRModulePromise;
  // Every other frame, read a high-contrast copy: dense QR codes on soft frames often only read that way.
  qrFrameCount += 1;
  let source = canvas;
  if (qrFrameCount % 2 === 0) {
    source = document.createElement('canvas');
    source.width = canvas.width;
    source.height = canvas.height;
    const context = source.getContext('2d', { willReadFrequently: true });
    context.filter = 'grayscale(1) contrast(3)';
    context.drawImage(canvas, 0, 0);
  }
  const { data, width, height } = source.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, source.width, source.height);
  return jsQR(data, width, height, { inversionAttempts: 'dontInvert' })?.data || '';
}

const QR_KEYS = {
  firstName: ['fname', 'fn', 'firstname', 'givenname', 'givennames'],
  middleName: ['mname', 'mn', 'middlename'],
  lastName: ['lname', 'ln', 'lastname', 'surname'],
  nameExtension: ['suffix', 'sf', 'nameextension'],
  birthdate: ['dob', 'dateofbirth', 'birthdate', 'bdate'],
};

function findQRValue(value, keys) {
  if (!value || typeof value !== 'object') return '';
  for (const [key, entry] of Object.entries(value)) {
    if (keys.includes(key.toLowerCase().replace(/[^a-z]/g, '')) && (typeof entry === 'string' || typeof entry === 'number')) {
      return String(entry).trim();
    }
  }
  for (const entry of Object.values(value)) {
    const found = findQRValue(entry, keys);
    if (found) return found;
  }
  return '';
}

// PhilSys cards carry signed JSON in the QR code, e.g. {"subject":{"fName":..,"lName":..,"DOB":..}}.
export function parsePhilSysQR(rawValue) {
  let data;
  try {
    data = JSON.parse(rawValue);
  } catch {
    return null;
  }
  const result = Object.fromEntries(Object.entries(QR_KEYS).map(([field, keys]) => [field, findQRValue(data, keys)]));
  result.birthdate = parseIDDate(result.birthdate);
  if (/^n\/?a$/i.test(result.nameExtension)) result.nameExtension = '';
  return result.firstName || result.lastName ? result : null;
}

// ---------- Names ----------

// Words printed on IDs that OCR sometimes returns in place of a name.
const NOT_A_NAME = /\b(name|names|last|first|middle|given|surname|apelyido|pangalan|gitnang|republic|republika|pilipinas|philippines|philippine|identification|card|national|date|birth|address|tirahan|sex|license|driver|signature)\b/i;

// Keep only name characters; return '' when what is left does not look like a real name.
export function cleanIDName(value) {
  if (!value) return '';
  const cleaned = String(value)
    .normalize('NFC')
    .replace(/[^A-Za-zÑñÁÉÍÓÚáéíóú .'\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.'\-\s]+|[.'\-\s]+$/g, '');
  if (!cleaned || NOT_A_NAME.test(cleaned)) return '';
  const words = cleaned.split(' ');
  // Every word needs 2+ letters, except middle initials like "S." when there is a longer word too.
  const longWords = words.filter((word) => word.replace(/[^A-Za-zÑñÁÉÍÓÚáéíóú]/g, '').length >= 2);
  if (!longWords.length || longWords.length < words.length - 1) return '';
  if (!/[aeiouyAEIOUY]/.test(cleaned)) return '';
  return cleaned;
}

export function cleanScannedNames(scanned) {
  return {
    ...scanned,
    firstName: cleanIDName(scanned.firstName),
    middleName: cleanIDName(scanned.middleName),
    lastName: cleanIDName(scanned.lastName),
    nameExtension: /^(Jr\.?|Sr\.?|II|III|IV|V)$/i.test(scanned.nameExtension?.trim() || '') ? scanned.nameExtension.trim() : '',
  };
}

// ---------- Dates ----------

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function toISODate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

// Handles "January 01, 1990", "01 JAN 1990", "1990/01/01", "01/01/1990", "1990-01-01".
export function parseIDDate(value) {
  if (!value) return '';
  const text = String(value).toLowerCase();

  const named = text.match(/\b([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/) || null;
  if (named) {
    const month = MONTHS.indexOf(named[1].slice(0, 3)) + 1;
    if (month) return toISODate(Number(named[3]), month, Number(named[2]));
  }
  const dayFirst = text.match(/\b(\d{1,2})\s+([a-z]{3,9})\.?,?\s+(\d{4})\b/);
  if (dayFirst) {
    const month = MONTHS.indexOf(dayFirst[2].slice(0, 3)) + 1;
    if (month) return toISODate(Number(dayFirst[3]), month, Number(dayFirst[1]));
  }

  const numeric = text.match(/\b(\d{1,4})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/);
  if (!numeric) return '';
  let [year, month, day] = [Number(numeric[3]), Number(numeric[1]), Number(numeric[2])];
  if (numeric[1].length === 4) {
    [year, month, day] = [Number(numeric[1]), Number(numeric[2]), Number(numeric[3])];
  } else if (numeric[3].length === 2) {
    year += year < 30 ? 2000 : 1900;
  }
  return toISODate(year, month, day);
}

// ---------- MRZ (passport) ----------

export const MRZ_WHITELIST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<';

function mrzCheckDigit(value) {
  const weights = [7, 3, 1];
  let sum = 0;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    let number = 0;
    if (char >= '0' && char <= '9') number = Number(char);
    else if (char >= 'A' && char <= 'Z') number = char.charCodeAt(0) - 55;
    sum += number * weights[index % 3];
  }
  return String(sum % 10);
}

const titleCase = (value) => value.toLowerCase().replace(/\b[a-z]/g, (char) => char.toUpperCase());

// Reads the two 44-character lines of a passport (TD3) MRZ.
export function parsePassportMRZ(text) {
  const lines = text.toUpperCase().split(/\r?\n/).map((line) => line.replace(/\s+/g, '').replace(/[«‹]/g, '<')).filter((line) => line.length >= 30);
  const nameLine = lines.find((line) => /^P[A-Z<][A-Z<]{3}/.test(line) && line.includes('<<'));
  const dataLine = lines.find((line) => /^[A-Z0-9<]{9}[0-9<][A-Z<]{3}\d{6}[0-9]/.test(line));
  if (!nameLine && !dataLine) return null;

  const result = { firstName: '', middleName: '', lastName: '', nameExtension: '', birthdate: '' };
  if (nameLine) {
    const [surname = '', given = ''] = nameLine.slice(5).split('<<').filter(Boolean);
    result.lastName = titleCase(surname.replace(/</g, ' ').trim());
    result.firstName = titleCase(given.replace(/</g, ' ').trim());
  }
  if (dataLine) {
    const dob = dataLine.slice(13, 19);
    if (mrzCheckDigit(dob) === dataLine[19]) {
      const yy = Number(dob.slice(0, 2));
      const currentYY = new Date().getFullYear() % 100;
      result.birthdate = toISODate(yy > currentYY ? 1900 + yy : 2000 + yy, Number(dob.slice(2, 4)), Number(dob.slice(4, 6)));
    }
  }
  return result.lastName || result.firstName || result.birthdate ? result : null;
}

// ---------- DeepIDV (server scan through our Worker) ----------

// DeepIDV only knows a few document types; everything else is detected automatically.
export const DEEPIDV_DOCUMENT_TYPES = {
  philsys: 'national_id',
  ephilid: 'national_id',
  drivers: 'drivers_license',
  passport: 'passport',
};

const NAME_SUFFIX = /^(JR|SR|II|III|IV|V)\.?$/i;

function toTitleCase(value) {
  return String(value || '').toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (match, start, letter) => start + letter.toUpperCase());
}

// Turn the Worker's DeepIDV result into the scanner's usual shape.
// DeepIDV gives first and last name plus the full printed name, so the middle name and
// suffix are whatever is left of the full name after removing the first and last names.
export function mapDeepIdvResult(result) {
  const words = (value) => String(value || '').replace(/,/g, ' ').split(/\s+/).filter(Boolean);
  const firstWords = words(result.firstName);
  const lastWords = words(result.lastName);
  let rest = words(result.fullName);
  for (const word of [...firstWords, ...lastWords]) {
    const index = rest.findIndex((candidate) => candidate.toUpperCase() === word.toUpperCase());
    if (index >= 0) rest.splice(index, 1);
  }
  // Only trust the leftover words when the full name really contained the first and last names.
  if (rest.length > 3) rest = [];
  let firstName = firstWords.filter((word) => !NAME_SUFFIX.test(word)).join(' ');
  const suffix = [...firstWords, ...rest].find((word) => NAME_SUFFIX.test(word)) || '';
  const middleName = rest.filter((word) => !NAME_SUFFIX.test(word)).join(' ');
  if (!firstName && firstWords.length) firstName = firstWords.join(' ');

  const birthdate = /^\d{4}-\d{2}-\d{2}$/.test(result.dateOfBirth || '') ? result.dateOfBirth : parseIDDate(result.dateOfBirth);
  const normalizedSuffix = suffix ? (/^(JR|SR)\.?$/i.test(suffix) ? `${toTitleCase(suffix.replace('.', ''))}.` : suffix.toUpperCase()) : '';

  return cleanScannedNames({
    firstName: toTitleCase(firstName),
    middleName: toTitleCase(middleName),
    lastName: toTitleCase(lastWords.join(' ')),
    nameExtension: normalizedSuffix,
    birthdate: birthdate || '',
    address: result.address || '',
    confidence: typeof result.confidence === 'number' ? result.confidence : null,
    source: 'deepidv',
  });
}

// Colour JPEG, at most maxDimension px on the long side, as base64 without the data: prefix.
// Keeps uploads small (usually 200–600 KB) so the scan is quick.
export async function imageToJpegBase64(source, maxDimension = 1600) {
  const bitmap = source instanceof HTMLCanvasElement ? source : await createImageBitmap(source);
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  if (typeof bitmap.close === 'function') bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}
