import React, { useState, useEffect, useId, useLayoutEffect, useRef } from 'react';
import { onAuthStateChanged, signInWithCustomToken, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, firebaseConfigured } from './firebase';
import {
  ID_TYPES, getIDType, prepareIDImage, cropCanvas, decodeQRCode, parsePhilSysQR,
  parseIDDate, parsePassportMRZ, MRZ_WHITELIST, cleanScannedNames,
  DEEPIDV_DOCUMENT_TYPES, mapDeepIdvResult, imageToJpegBase64,
} from './idScanner';
import IDCameraScanner from './IDCameraScanner';
import BlinkIdScanner, { blinkIdLicenseKey } from './BlinkIdScanner';
import { 
  BookOpen, Mic, Trophy, Users, ShieldAlert, Award, Heart, Flame, 
  MapPin, Calendar, Mail, Lock, User, Eye, EyeOff, ArrowRight, 
  ArrowLeft, CheckCircle, Sparkles, LogOut, Smartphone, Globe, RefreshCw,
  ChevronDown, Moon, Sun, Search, Camera, Upload, AlertCircle
} from 'lucide-react';

// The four most used IDs, shown as one-tap chips. Every other ID is in the 'Other valid IDs' dropdown.
const POPULAR_ID_CHIPS = [
  { id: 'philsys', label: 'National ID' },
  { id: 'drivers', label: "Driver's License" },
  { id: 'passport', label: 'Passport' },
  { id: 'umid', label: 'UMID' },
];

const registrationOtpApiUrl = (import.meta.env.VITE_OTP_API_URL || '').replace(/\/+$/, '');
// Set VITE_ID_SCANNER=deepidv to read IDs with DeepIDV through the Worker's /scan-id route.
const deepIdvEnabled = import.meta.env.VITE_ID_SCANNER === 'deepidv' && Boolean(registrationOtpApiUrl);

async function callRegistrationOtpApi(endpoint, payload) {
  if (!registrationOtpApiUrl) {
    throw new Error('The OTP Worker URL is missing. Set VITE_OTP_API_URL in .env.local and restart the app.');
  }

  const response = await fetch(`${registrationOtpApiUrl}/${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('The OTP service returned an invalid response.');
  }
  if (!response.ok) throw new Error(result.error || 'The OTP service could not complete the request.');
  return result;
}

// Red message under a form field. Renders nothing when there is no error.
function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <p id={id} className="field-error-text mt-1 flex items-start gap-1 text-[11px] font-semibold">
      <AlertCircle size={13} className="mt-px shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}

function SearchableLocationSelect({ id, label, value, options, placeholder, loading, disabled, required = false, error = '', onSelect }) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const containerRef = useRef(null);
  const filteredOptions = options.filter((option) => option.name.toLowerCase().includes(searchTerm.toLowerCase()));

  useEffect(() => {
    if (!isOpen) return undefined;
    const closeOnOutsideClick = (event) => {
      if (!containerRef.current?.contains(event.target)) {
        setIsOpen(false);
        setSearchTerm('');
      }
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [isOpen]);

  return (
    <div className="relative" ref={containerRef}>
      <label id={`${id}-label`} className="mb-1 block text-xs font-bold text-slate-700">{label}</label>
      <button
        id={id}
        type="button"
        aria-labelledby={`${id}-label`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-required={required}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        disabled={disabled}
        onClick={() => { setIsOpen(!isOpen); setSearchTerm(''); }}
        className="location-trigger flex w-full items-center justify-between gap-2 rounded-md border px-3 py-2.5 text-left text-xs font-medium disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="truncate">{loading ? 'Loading...' : value || placeholder}</span>
        <ChevronDown size={15} className={`shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
      </button>
      {isOpen && (
        <div className="location-menu absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-md border shadow-xl">
          <div className="location-search flex items-center gap-2 border-b px-3">
            <Search size={14} aria-hidden="true" />
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder={`Search ${label.toLowerCase()}`}
              aria-label={`Search ${label.toLowerCase()}`}
              autoFocus
              className="w-full border-0 bg-transparent py-2.5 text-xs outline-none"
            />
          </div>
          <div id={`${id}-options`} role="listbox" aria-labelledby={`${id}-label`} className="max-h-48 overflow-y-auto p-1">
            {filteredOptions.length ? filteredOptions.map((option) => (
              <button
                key={option.code}
                type="button"
                role="option"
                aria-selected={value === option.name}
                onClick={() => { onSelect(option); setIsOpen(false); setSearchTerm(''); }}
                className={`location-option block w-full rounded px-2.5 py-2 text-left text-xs ${value === option.name ? 'is-selected' : ''}`}
              >
                {option.name}
              </button>
            )) : <p className="px-3 py-4 text-xs text-slate-500">No locations match that search.</p>}
          </div>
        </div>
      )}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}

function normalizeIDText(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Letters and digits only, so OCR spacing does not matter: "MALPITICAGYY OF SAN" -> "malpiticagyyofsan".
function squashIDText(value) {
  return normalizeIDText(value).replace(/ /g, '');
}

// True when `needle` appears in `haystack` with at most `maxErrors` wrong, missing or extra letters
// (OCR often drops a letter, e.g. "SAN ERNANDO").
function includesApproximately(haystack, needle, maxErrors) {
  let previous = new Array(needle.length + 1).fill(0).map((_, index) => index);
  for (const letter of haystack) {
    const current = [0];
    for (let index = 1; index <= needle.length; index += 1) {
      const cost = needle[index - 1] === letter ? 0 : 1;
      current[index] = Math.min(previous[index - 1] + cost, previous[index] + 1, current[index - 1] + 1);
    }
    if (current[needle.length] <= maxErrors) return true;
    previous = current;
  }
  return false;
}

// The barangay whose name appears in the scanned address; the longest wins ("San Jose Matulid" over "San Jose").
function findBarangayInText(barangays, text) {
  const exact = barangays.find((location) => normalizeIDText(location.name) === normalizeIDText(text));
  if (exact) return exact;
  const squashed = squashIDText(text);
  return barangays
    .map((location) => ({ location, name: squashIDText(location.name) }))
    .filter(({ name }) => name.length >= 5 && squashed.includes(name))
    .sort((first, second) => second.name.length - first.name.length)[0]?.location || null;
}

// PhilSys cards: the QR on the back has the exact name and birthday, the front has the address.
// Combine the two scans, trusting the QR for names and dates and the printed text for the address.
function mergeIDSides(first, second) {
  const fromQR = [first, second].find((side) => side.source === 'qr');
  const fromText = [first, second].find((side) => side !== fromQR) || second;
  const nameSide = fromQR || second;
  const pick = (field, primary, secondary) => primary[field] || secondary[field] || '';
  return {
    ...second,
    firstName: pick('firstName', nameSide, fromText),
    middleName: pick('middleName', nameSide, fromText),
    lastName: pick('lastName', nameSide, fromText),
    nameExtension: pick('nameExtension', nameSide, fromText),
    birthdate: pick('birthdate', nameSide, fromText),
    municipality: fromText.municipality || nameSide.municipality || null,
    barangay: pick('barangay', fromText, nameSide),
    addressText: pick('addressText', fromText, nameSide),
    source: fromQR && fromQR !== fromText ? 'qr+text' : second.source,
  };
}

function mapFirebaseProfile(authUser, profile = {}) {
  const nameParts = (authUser.displayName || '').split(/\s+/).filter(Boolean);
  return {
    ...profile,
    first_name: profile.first_name || nameParts[0] || authUser.email?.split('@')[0] || 'Learner',
    last_name: profile.last_name || nameParts.slice(1).join(' ') || '',
    email: profile.email || authUser.email || '',
    municipality: profile.municipality || '',
    barangay: profile.barangay || '',
    role: profile.role || 'Contributor',
    current_streak: profile.current_streak ?? 0,
    total_points: profile.total_points ?? 0,
    pet_name: profile.pet_name || 'Learning companion',
    pet_type: profile.pet_type || 'bird',
  };
}

function getFirebaseErrorMessage(error) {
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found'].includes(error?.code)) {
    return 'The email or password is incorrect.';
  }
  if (error?.code === 'auth/invalid-email') return 'Enter a valid email address.';
  if (error?.code === 'auth/user-disabled') return 'This account has been disabled. Contact support for help.';
  if (error?.code === 'auth/too-many-requests') return 'Too many attempts. Please wait and try again.';
  if (error?.code === 'auth/network-request-failed') return 'Unable to reach the sign-in service. Check your connection and try again.';
  if (typeof error?.code === 'string' && error.code.startsWith('auth/')) {
    return 'Unable to sign in. Check your details and try again.';
  }
  return error?.message || 'Something went wrong. Please try again.';
}

function readIDField(lines, pattern) {
  const index = lines.findIndex((line) => pattern.test(line));
  if (index < 0) return '';
  const match = lines[index].match(pattern);
  const inlineValue = match?.[1]?.trim();
  if (inlineValue) return inlineValue;

  const nextLine = lines.slice(index + 1).find((line) => line && !new RegExp(`^${ID_LABEL_PREFIX}(surname|last name|family name|given names?|first name|middle names?|name extension|suffix|date of birth|birth date|birthdate|dob|sex|address|barangay|brgy\\.?|city|municipality)\\b`, 'i').test(line));
  return nextLine || '';
}

// Bilingual labels such as "Apelyido/Last Name" or "Petsa ng Kapanganakan/Date of Birth".
const ID_LABEL_PREFIX = '(?:[a-z ]+\\/\\s*)?';
const idLabel = (labels) => new RegExp(`^${ID_LABEL_PREFIX}(?:${labels})\\s*[:#-]?\\s*(.*)$`, 'i');

// Words that mark a label line rather than a value, in English and Filipino.
const ID_LABEL_WORDS = /\b(last name|surname|family name|apelyido|given names?|first name|pangalan|middle names?|gitnang|name extension|suffix|date of birth|birth\s*date|birthdate|kapanganakan|dob|sex|kasarian|address|tirahan|nationality|blood type)\b/i;

// The longest run of capitalised words in an OCR line, e.g. "| im —- POLITA Le" -> "POLITA".
// Philippine IDs print names in capitals, so this drops the noise OCR adds around them.
function capitalisedName(line) {
  const runs = line.match(/[A-ZÑ][A-ZÑ'.-]*[A-ZÑ.](?:\s+[A-ZÑ][A-ZÑ'.-]*[A-ZÑ.])*/g) || [];
  return runs.sort((first, second) => second.length - first.length)[0] || '';
}

// A name under a label such as "Apelyido/Last Name". The label may have OCR noise before it,
// and the value is either after the label on the same line or on one of the next two lines.
function readIDNameField(lines, labels) {
  const labelPattern = new RegExp(`(?:^|[^a-z])(?:${labels})\\b\\s*[:#-]?\\s*(.*)$`, 'i');
  const index = lines.findIndex((line) => labelPattern.test(line));
  if (index < 0) return '';
  const inline = capitalisedName(lines[index].match(labelPattern)?.[1] || '');
  if (inline.replace(/[^A-ZÑ]/g, '').length >= 2) return inline;
  for (const line of lines.slice(index + 1, index + 3)) {
    if (ID_LABEL_WORDS.test(line)) continue;
    const value = capitalisedName(line);
    if (value) return value;
  }
  return '';
}

// "..., MALPITIC, CITY OF SAN FERNANDO, PAMPANGA": the barangay is the part just before the city.
function barangayBeforeCity(lines, city) {
  if (!city) return '';
  const index = lines.findIndex((line) => /\b(address|tirahan)\b/i.test(line));
  if (index < 0) return '';
  const address = lines.slice(index + 1, index + 4).join(' ');
  const parts = address.split(',').map((part) => part.trim());
  const cityWords = normalizeIDText(city.name.replace(/^City of /i, '')).split(' ');
  const cityIndex = parts.findIndex((part) => cityWords.every((word) => normalizeIDText(part).split(' ').includes(word)) || normalizeIDText(part).includes(normalizeIDText(city.name)));
  const before = cityIndex > 0 ? parts[cityIndex - 1] : '';
  // Skip house numbers like "BLK. 35 LT. 11 PHASE 2"; a barangay name has no digits.
  return /\d/.test(before) ? '' : before.replace(/[^A-Za-zÑñ .'-]/g, '').trim();
}

// "DELA CRUZ, JUAN SANTOS" under a "Last Name, First Name, Middle Name" label (LTO style).
function readCombinedNameLine(lines) {
  const index = lines.findIndex((line) => /last\s*name\s*,\s*first\s*name/i.test(line));
  if (index < 0) return null;
  const value = lines.slice(index + 1).find((line) => line.includes(','));
  if (!value) return null;
  const [last, rest = ''] = value.split(/,(.*)/s).map((part) => part.trim());
  const parts = rest.split(/\s+/).filter(Boolean);
  const suffixMatch = parts.at(-1)?.match(/^(Jr\.?|Sr\.?|II|III|IV|V)$/i);
  if (suffixMatch) parts.pop();
  return {
    lastName: last,
    firstName: parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] || '',
    middleName: parts.length > 1 ? parts.at(-1) : '',
    nameExtension: suffixMatch?.[1] || '',
  };
}

function parseIDText(text, municipalityOptions) {
  const lines = text.split(/\r?\n/).map((line) => line.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const combinedName = readCombinedNameLine(lines);
  const surname = combinedName ? '' : readIDNameField(lines, 'surname|last name|family name');
  const givenNames = combinedName ? '' : readIDNameField(lines, 'given names?|first name|forename');
  const middleName = combinedName ? '' : readIDNameField(lines, 'middle names?');
  const suffix = readIDField(lines, idLabel('name extension|suffix'));
  const fullName = combinedName ? '' : readIDField(lines, idLabel('full name|cardholder name|name'));
  const birthdateText = readIDField(lines, idLabel('date of birth|birth date|birthdate|dob'));
  const barangayText = readIDField(lines, /^(?:barangay|brgy\.?)\s*[:#-]?\s*(.*)$/i).split(',')[0].trim();

  let parsedFirstName = combinedName?.firstName || '';
  let parsedMiddleName = combinedName?.middleName || middleName;
  let parsedLastName = combinedName?.lastName || surname;
  let parsedSuffix = combinedName?.nameExtension || suffix;

  if (fullName && (!parsedFirstName || !parsedLastName)) {
    const parts = fullName.split(',').map((part) => part.trim()).filter(Boolean);
    const firstPart = parts.length > 1 ? parts.slice(1).join(' ') : parts[0];
    const lastPart = parts.length > 1 ? parts[0] : '';
    const nameParts = firstPart.split(/\s+/).filter(Boolean);
    const suffixMatch = nameParts.at(-1)?.match(/^(Jr\.?|Sr\.?|II|III|IV|V)$/i);
    if (suffixMatch && !parsedSuffix) parsedSuffix = suffixMatch[1];
    if (suffixMatch) nameParts.pop();
    if (!parsedFirstName) parsedFirstName = nameParts[0] || '';
    if (!parsedMiddleName && nameParts.length > 1) parsedMiddleName = nameParts.slice(1).join(' ');
    if (!parsedLastName) parsedLastName = lastPart || (parts.length === 1 ? nameParts.pop() || '' : '');
  }

  if (givenNames) parsedFirstName = givenNames;
  const rawBirthdate = birthdateText || text.match(/(?:date of birth|birth date|birthdate|dob)\s*[:#-]?\s*([^\n]+)/i)?.[1] || '';
  let parsedBirthdate = parseIDDate(rawBirthdate);
  if (!parsedBirthdate) {
    // Labels sharing one row (e.g. LTO "Nationality Sex Date of Birth Weight"): look at the next lines.
    const labelIndex = lines.findIndex((line) => /date of birth|birth\s*date|kapanganakan|\bdob\b/i.test(line));
    for (const line of labelIndex < 0 ? [] : lines.slice(labelIndex, labelIndex + 3)) {
      parsedBirthdate = parseIDDate(line);
      if (parsedBirthdate) break;
    }
  }
  // Ignore "Place of Birth" (on the back of PhilSys cards): it is not where the person lives.
  // OCR mangles this label ("Kapanganaken/Phate af"), so also accept "kapanganakan" without "petsa"/"date".
  const birthPlaceIndex = lines.findIndex((line) => /place of birth|lugar\b/i.test(line) || (/kapangana/i.test(line) && !/petsa|\bdate\b/i.test(line)));
  const addressLines = birthPlaceIndex < 0 ? lines : [...lines.slice(0, birthPlaceIndex), ...lines.slice(birthPlaceIndex + 3)];
  const normalizedText = ` ${normalizeIDText(addressLines.join(' '))} `;
  const cityAliases = municipalityOptions
    .flatMap((location) => {
      const aliases = [location.name, location.name.replace(/^City of /i, '').replace(/ City$/i, '')];
      return aliases.map((alias) => ({ location, alias: normalizeIDText(alias) }));
    })
    .filter(({ alias }) => alias)
    .sort((first, second) => second.alias.length - first.alias.length);
  // The address printed under "Address"/"Tirahan", used for the city and barangay.
  const addressIndex = lines.findIndex((line) => /\b(address|tirahan|irahan)\b/i.test(line));
  const addressText = addressIndex < 0 ? '' : lines.slice(addressIndex + 1, addressIndex + 4).join(' ');
  // The back of a PhilSys card has no address, only the place of birth: read no city from it.
  const isCardBack = addressIndex < 0 && /blood type|dugo|marital|sibil|date of issue|pagkakaloob/i.test(text);
  let city = isCardBack ? null : cityAliases.find(({ alias }) => normalizedText.includes(` ${alias} `))?.location || null;
  if (!city && !isCardBack) {
    // OCR misread a letter: allow one error in names of 8+ letters, two in names of 12+.
    const squashedAddress = squashIDText(addressText || addressLines.join(' '));
    city = cityAliases.find(({ alias }) => {
      const name = alias.replace(/ /g, '');
      const maxErrors = name.length >= 12 ? 2 : name.length >= 8 ? 1 : 0;
      return maxErrors > 0 && includesApproximately(squashedAddress, name, maxErrors);
    })?.location || null;
  }

  return {
    firstName: parsedFirstName,
    middleName: parsedMiddleName,
    lastName: parsedLastName,
    nameExtension: parsedSuffix,
    birthdate: parsedBirthdate,
    municipality: city,
    barangay: barangayText || barangayBeforeCity(lines, city),
    addressText,
  };
}

// A cartoon carabao seen from the side, walking. Decorative only; the walk itself is CSS.
function WalkingCarabao() {
  return (
    <span className="walker" aria-hidden="true">
      <span className="walker-flip">
        <svg viewBox="0 0 64 42" width="52" height="34">
          <g className="walker-legs-back">
            <rect x="14" y="24" width="5" height="14" rx="2.5" fill="#6b7684" stroke="#2b3440" strokeWidth="1.2" />
            <rect x="36" y="24" width="5" height="14" rx="2.5" fill="#6b7684" stroke="#2b3440" strokeWidth="1.2" />
          </g>
          <g className="walker-body">
            {/* Tail */}
            <path className="walker-tail" d="M8 18 C3 20 3 26 5 29" fill="none" stroke="#2b3440" strokeWidth="1.8" strokeLinecap="round" />
            {/* Body */}
            <ellipse cx="26" cy="20" rx="18" ry="10" fill="#808b99" stroke="#2b3440" strokeWidth="1.3" />
            {/* Head */}
            <ellipse cx="48" cy="16" rx="8.5" ry="7.5" fill="#808b99" stroke="#2b3440" strokeWidth="1.3" />
            {/* Horn sweeping back */}
            <path d="M46 10 C40 3 32 4 31 9 C35 7 40 8 44 12 Z" fill="#efe4cc" stroke="#2b3440" strokeWidth="1.1" strokeLinejoin="round" />
            {/* Ear, eye, cheek, muzzle */}
            <ellipse cx="42" cy="13" rx="3.5" ry="2" transform="rotate(-25 42 13)" fill="#6b7684" stroke="#2b3440" strokeWidth="1" />
            <circle cx="49.5" cy="14" r="1.6" fill="#1b222b" />
            <ellipse cx="47" cy="19" rx="2" ry="1.3" fill="#f4a3a8" opacity="0.8" />
            <ellipse cx="54" cy="19" rx="4.5" ry="3.8" fill="#b7c0cb" stroke="#2b3440" strokeWidth="1.1" />
            <circle cx="56" cy="18.5" r="0.9" fill="#2b3440" />
          </g>
          <g className="walker-legs-front">
            <rect x="19" y="24" width="5" height="14" rx="2.5" fill="#808b99" stroke="#2b3440" strokeWidth="1.2" />
            <rect x="41" y="24" width="5" height="14" rx="2.5" fill="#808b99" stroke="#2b3440" strokeWidth="1.2" />
          </g>
        </svg>
      </span>
    </span>
  );
}

// A cartoon carabao that peeks out beside the "Join the community" button. Decorative only.
function CarabaoPet() {
  return (
    <span className="join-pet" aria-hidden="true">
      <svg viewBox="0 0 72 64" width="64" height="57">
        <g className="join-pet-head">
          {/* Horns */}
          <path d="M24 20 C12 21 5 14 8 3 C12 11 17 13 25 13" fill="#efe4cc" stroke="#2b3440" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M48 20 C60 21 67 14 64 3 C60 11 55 13 47 13" fill="#efe4cc" stroke="#2b3440" strokeWidth="1.5" strokeLinejoin="round" />
          {/* Ears */}
          <ellipse cx="17" cy="25" rx="7" ry="4" transform="rotate(-20 17 25)" fill="#6b7684" stroke="#2b3440" strokeWidth="1.5" />
          <ellipse cx="55" cy="25" rx="7" ry="4" transform="rotate(20 55 25)" fill="#6b7684" stroke="#2b3440" strokeWidth="1.5" />
          {/* Head */}
          <ellipse cx="36" cy="30" rx="16" ry="15" fill="#808b99" stroke="#2b3440" strokeWidth="1.5" />
          {/* Eyes (they blink) */}
          <g className="join-pet-eyes">
            <circle cx="29" cy="26" r="2.6" fill="#1b222b" />
            <circle cx="43" cy="26" r="2.6" fill="#1b222b" />
            <circle cx="29.9" cy="25.1" r="0.9" fill="#ffffff" />
            <circle cx="43.9" cy="25.1" r="0.9" fill="#ffffff" />
          </g>
          {/* Cheeks */}
          <ellipse cx="24" cy="33" rx="3" ry="2" fill="#f4a3a8" opacity="0.8" />
          <ellipse cx="48" cy="33" rx="3" ry="2" fill="#f4a3a8" opacity="0.8" />
          {/* Muzzle */}
          <ellipse cx="36" cy="38" rx="10" ry="7" fill="#b7c0cb" stroke="#2b3440" strokeWidth="1.5" />
          <ellipse cx="32.5" cy="37" rx="1.4" ry="2" fill="#2b3440" />
          <ellipse cx="39.5" cy="37" rx="1.4" ry="2" fill="#2b3440" />
          <path d="M33 41.5 Q36 43.5 39 41.5" fill="none" stroke="#2b3440" strokeWidth="1.3" strokeLinecap="round" />
        </g>
        {/* Waving hoof */}
        <g className="join-pet-hoof">
          <rect x="8" y="44" width="10" height="16" rx="5" fill="#808b99" stroke="#2b3440" strokeWidth="1.5" />
          <rect x="8" y="54" width="10" height="6" rx="3" fill="#3a434f" />
        </g>
      </svg>
    </span>
  );
}

export default function App() {
  // Navigation & Auth State
  const [currentView, setCurrentView] = useState('auth'); // 'landing', 'auth', 'dashboard'
  const [dashboardTab, setDashboardTab] = useState('home');
  const [leaderboardPeriod, setLeaderboardPeriod] = useState('weekly');
  const [authTab, setAuthTab] = useState('login'); // 'login', 'register'
  // The form on screen lags behind authTab so the old form can animate out first.
  const [registerStep, setRegisterStep] = useState(1); // 1: Personal info, 2: Credentials
  const [user, setUser] = useState(null);
  const [theme, setTheme] = useState(() => localStorage.getItem('amanung-theme') || 'light');
  
  // Form States - Login
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Form States - Register
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [nameExtension, setNameExtension] = useState('');
  const [birthdate, setBirthdate] = useState('');
  const [municipality, setMunicipality] = useState('');
  const [municipalityOptions, setMunicipalityOptions] = useState([]);
  const [selectedCityCode, setSelectedCityCode] = useState('');
  const [barangay, setBarangay] = useState('');
  const [barangayOptions, setBarangayOptions] = useState([]);
  const [barangayOptionsCityCode, setBarangayOptionsCityCode] = useState('');
  const [pendingScannedBarangay, setPendingScannedBarangay] = useState('');
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [idScanStatus, setIdScanStatus] = useState('idle');
  const [idScanProgress, setIdScanProgress] = useState(0);
  const [idScanMessage, setIdScanMessage] = useState('');
  const [idScannerReady, setIdScannerReady] = useState(false);
  const [scannedIDReview, setScannedIDReview] = useState(null);
  const [selectedIDType, setSelectedIDType] = useState('');
  const [idPanelOpen, setIdPanelOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [blinkIdOpen, setBlinkIdOpen] = useState(false);
  const [selectedGuestFeature, setSelectedGuestFeature] = useState('dictionary');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [registrationOtp, setRegistrationOtp] = useState('');
  // Every email a code was sent to, with when it was sent. Switching back to an earlier email
  // keeps its code usable (the Worker keeps one code per email for 10 minutes).
  const [otpSentEmails, setOtpSentEmails] = useState({});
  const [otpSending, setOtpSending] = useState(false);
  const [otpFailedFor, setOtpFailedFor] = useState('');
  const [otpClock, setOtpClock] = useState(() => Date.now());
  // Emails whose automatic send failed: they are not retried on their own (the person uses "Try again").
  const autoOtpEmailsRef = useRef(new Set());
  const [authLoading, setAuthLoading] = useState(false);

  // Validation & Feedback
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const hasOtpForCurrentEmail = Boolean(
    regEmail.trim() && otpSentEmails[regEmail.trim().toLowerCase()]
  );
  // The Worker allows one code per email per minute.
  const otpSentAt = otpSentEmails[regEmail.trim().toLowerCase()] || 0;

  // Keep date bounds in local calendar time and clamp leap-day birthdays.
  const formatDateInput = (date) => [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
  const subtractYears = (date, years) => {
    const result = new Date(date);
    const originalMonth = result.getMonth();
    result.setFullYear(result.getFullYear() - years);
    if (result.getMonth() !== originalMonth) result.setDate(0);
    return result;
  };
  const today = new Date();
  const todayStr = formatDateInput(today);
  const maxDate = formatDateInput(subtractYears(today, 13));
  const minDate = formatDateInput(subtractYears(today, 120));
  const birthdateOutOfRange = Boolean(birthdate) && (birthdate > maxDate || birthdate < minDate);

  // Accessible ID generation
  const loginEmailId = useId();
  const loginPasswordId = useId();
  const regFirstNameId = useId();
  const regMiddleNameId = useId();
  const regLastNameId = useId();
  const regExtensionId = useId();
  const regBirthdateId = useId();
  const regMunicipalityId = useId();
  const regEmailId = useId();
  const regPasswordId = useId();
  const regConfirmPasswordId = useId();
  const idFileInputRef = useRef(null);
  const deepIdvTriedRef = useRef(false);
  // The first side of a two-sided PhilSys scan, waiting to be combined with the other side.
  const otherIDSideRef = useRef(null);

  // Login/Register 3D switch. Both forms stay mounted; the stage takes the height of the active one.
  const loginPaneRef = useRef(null);
  const registerPaneRef = useRef(null);
  const [authPaneHeights, setAuthPaneHeights] = useState({});
  const [authTabMotion, setAuthTabMotion] = useState(null); // null until the first switch, then 'to-login' | 'to-register'

  useLayoutEffect(() => {
    const panes = { login: loginPaneRef.current, register: registerPaneRef.current };
    if (!panes.login || !panes.register) return undefined;
    const measure = () => setAuthPaneHeights({
      login: panes.login.offsetHeight,
      register: panes.register.offsetHeight,
      width: panes.login.parentElement?.offsetWidth ?? 0,
    });
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(panes.login);
    observer.observe(panes.register);
    return () => observer.disconnect();
  }, [currentView]);

  const heroTiltRef = useRef(null);
  const tiltHero = (event) => {
    if (event.pointerType !== 'mouse' || !heroTiltRef.current) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width - 0.5;
    const y = (event.clientY - box.top) / box.height - 0.5;
    heroTiltRef.current.style.setProperty('--hero-tilt-x', `${(-y * 8).toFixed(2)}deg`);
    heroTiltRef.current.style.setProperty('--hero-tilt-y', `${(x * 10).toFixed(2)}deg`);
  };
  const resetHeroTilt = () => {
    heroTiltRef.current?.style.setProperty('--hero-tilt-x', '0deg');
    heroTiltRef.current?.style.setProperty('--hero-tilt-y', '0deg');
  };

  const switchAuthTab = (tab) => {
    if (tab === authTab) return;
    setAuthTabMotion(tab === 'register' ? 'to-register' : 'to-login');
    setAuthTab(tab);
    if (tab === 'register') setRegisterStep(1);
    setErrorMsg('');
    setSuccessMsg('');
  };

  const idOCRWorkerRef = useRef(null);
  const idOCRWorkerPromiseRef = useRef(null);
  const idScanActiveRef = useRef(false);

  useEffect(() => {
    if (!firebaseConfigured) return undefined;
    return onAuthStateChanged(auth, async (authUser) => {
      if (!authUser) {
        setUser(null);
        return;
      }

      try {
        const profileSnapshot = await getDoc(doc(db, 'users', authUser.uid));
        setUser(mapFirebaseProfile(authUser, profileSnapshot.exists() ? profileSnapshot.data() : {}));
      } catch (error) {
        console.error('Could not load the signed-in profile.', error);
        setUser(mapFirebaseProfile(authUser));
      }
      setCurrentView('dashboard');
    });
  }, []);

  useEffect(() => {
    localStorage.setItem('amanung-theme', theme);
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  useEffect(() => {
    const imageUrl = scannedIDReview?.imageUrl;
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [scannedIDReview?.imageUrl]);

  useEffect(() => {
    const controller = new AbortController();

    const loadMunicipalities = async () => {
      try {
        const response = await fetch('https://psgc.gitlab.io/api/provinces/035400000/cities-municipalities/', { signal: controller.signal });
        if (!response.ok) throw new Error('Unable to load Pampanga cities and municipalities.');
        const locations = await response.json();
        locations.sort((first, second) => first.name.localeCompare(second.name));
        setMunicipalityOptions(locations);

        const defaultLocation = locations.find((location) => location.name === 'City of San Fernando') || locations[0];
        if (defaultLocation) {
          setMunicipality(defaultLocation.name);
          setSelectedCityCode(defaultLocation.code);
        }
      } catch (error) {
        if (error.name !== 'AbortError') setLocationError(error.message);
      }
    };

    loadMunicipalities();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!selectedCityCode) return undefined;
    const controller = new AbortController();
    setLocationLoading(true);
    setLocationError('');
    setBarangay('');
    setBarangayOptions([]);
    setBarangayOptionsCityCode('');

    const loadBarangays = async () => {
      try {
        const response = await fetch(`https://psgc.gitlab.io/api/cities-municipalities/${selectedCityCode}/barangays/`, { signal: controller.signal });
        if (!response.ok) throw new Error('Unable to load barangays for this location.');
        const locations = await response.json();
        locations.sort((first, second) => first.name.localeCompare(second.name));
        setBarangayOptions(locations);
        setBarangayOptionsCityCode(selectedCityCode);
      } catch (error) {
        if (error.name !== 'AbortError') setLocationError(error.message);
      } finally {
        if (!controller.signal.aborted) setLocationLoading(false);
      }
    };

    loadBarangays();
    return () => controller.abort();
  }, [selectedCityCode]);

  useEffect(() => {
    if (!pendingScannedBarangay || barangayOptionsCityCode !== selectedCityCode || !barangayOptions.length) return;
    const matchingBarangay = findBarangayInText(barangayOptions, pendingScannedBarangay);
    if (matchingBarangay) setBarangay(matchingBarangay.name);
    setPendingScannedBarangay('');
  }, [pendingScannedBarangay, barangayOptionsCityCode, selectedCityCode, barangayOptions]);

  const getIDOCRWorker = async () => {
    if (idOCRWorkerRef.current) return idOCRWorkerRef.current;
    if (!idOCRWorkerPromiseRef.current) {
      idOCRWorkerPromiseRef.current = import('tesseract.js')
        .then(({ createWorker }) => createWorker('eng', 1, {
          // Self-hosted "fast" model (public/tessdata): smaller download and quicker recognition.
          langPath: `${window.location.origin}${import.meta.env.BASE_URL}tessdata`,
          cachePath: 'amanung-tessdata-fast',
          logger: (progress) => {
            if (!idScanActiveRef.current) return;
            if (progress.status === 'recognizing text') {
              setIdScanProgress(Math.round((progress.progress || 0) * 100));
              setIdScanMessage('Reading text from your ID...');
            } else if (progress.status === 'loading language traineddata') {
              setIdScanMessage('Loading the scanner for first use...');
            }
          },
        }))
        .then((worker) => {
          idOCRWorkerRef.current = worker;
          setIdScannerReady(true);
          return worker;
        })
        .catch((error) => {
          idOCRWorkerPromiseRef.current = null;
          throw error;
        });
    }
    return idOCRWorkerPromiseRef.current;
  };

  useEffect(() => {
    if (authTab !== 'register' || registerStep !== 1) return;
    getIDOCRWorker().catch(() => {});
  }, [authTab, registerStep]);

  const handleIDScan = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setIdScanStatus('error');
      setIdScanMessage('Choose an image of your ID.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setIdScanStatus('error');
      setIdScanMessage('Choose an image smaller than 15 MB.');
      event.target.value = '';
      return;
    }

    const idType = getIDType(selectedIDType);
    if (!idType) {
      setIdScanStatus('error');
      setIdScanMessage('Choose the type of ID you will scan first.');
      event.target.value = '';
      return;
    }

    setCameraOpen(false);
    setIdScanStatus('scanning');
    idScanActiveRef.current = true;
    deepIdvTriedRef.current = false;
    setIdScanProgress(0);
    setIdScanMessage('Preparing your image...');

    try {
      const scanned = await readIDImage(file, idType);
      showScannedIDReview(scanned, file, idType);
    } catch (error) {
      setIdScanStatus('error');
      setIdScanMessage('The ID could not be read. Try a clearer, well-lit image or enter your details manually.');
    } finally {
      idScanActiveRef.current = false;
      event.target.value = '';
    }
  };

  const countScannedFields = (scanned) => [scanned.firstName, scanned.middleName, scanned.lastName, scanned.nameExtension, scanned.birthdate, scanned.municipality, scanned.barangay].filter(Boolean).length;

  // Shared by photo upload and live camera. `source` is a File/Blob or a canvas.
  const readIDImage = async (source, idType) => {
    // PhilSys: the QR code already holds the details, so no OCR is needed when it reads.
    if (idType.method === 'qr') {
      setIdScanMessage('Looking for the QR code...');
      const qrData = await decodeQRCode(source).catch(() => '');
      const fromQR = qrData ? parsePhilSysQR(qrData) : null;
      if (fromQR) return { ...fromQR, municipality: null, barangay: '', source: 'qr' };
      setIdScanMessage('QR code not readable. Reading the printed text instead...');
    }

    // DeepIDV is billed per scan, so it is tried once per camera session or upload.
    if (deepIdvEnabled && !deepIdvTriedRef.current) {
      deepIdvTriedRef.current = true;
      try {
        setIdScanMessage('Reading your ID...');
        setIdScanProgress(30);
        const image = await imageToJpegBase64(source);
        setIdScanProgress(60);
        const result = await callRegistrationOtpApi('scan-id', { image, documentType: DEEPIDV_DOCUMENT_TYPES[idType.id] || 'auto' });
        const mapped = mapDeepIdvResult(result);
        const fromAddress = mapped.address ? parseIDText(mapped.address, municipalityOptions) : {};
        const barangayInAddress = mapped.address.match(/\b(?:barangay|brgy\.?)\s+([^,]+)/i)?.[1]?.trim() || '';
        return { ...mapped, municipality: fromAddress.municipality || null, barangay: fromAddress.barangay || barangayInAddress };
      } catch (error) {
        console.warn('DeepIDV scan failed; using the built-in scanner.', error);
        setIdScanMessage(`${error.message} Using the built-in scanner instead...`);
      }
    }

    let imageForOCR = source;
    try {
      imageForOCR = await prepareIDImage(source);
    } catch {
      imageForOCR = source;
    }
    const worker = await getIDOCRWorker();
    setIdScannerReady(true);

    // Passport: read only the MRZ strip at the bottom with a restricted character set.
    if (idType.method === 'mrz' && imageForOCR instanceof HTMLCanvasElement) {
      setIdScanMessage('Reading the passport code lines...');
      await worker.setParameters({ tessedit_char_whitelist: MRZ_WHITELIST });
      try {
        const { data: { text } } = await worker.recognize(cropCanvas(imageForOCR, { top: 0.62, height: 0.38 }));
        const fromMRZ = parsePassportMRZ(text);
        if (fromMRZ) return { ...fromMRZ, municipality: null, barangay: '', source: 'mrz' };
      } finally {
        await worker.setParameters({ tessedit_char_whitelist: '' });
      }
    }

    setIdScanMessage('Reading text from your ID...');
    const { data: { text } } = await worker.recognize(imageForOCR);
    return { ...cleanScannedNames(parseIDText(text, municipalityOptions)), source: 'text' };
  };

  const showScannedIDReview = (scanned, image, idType) => {
    setIdScanProgress(100);
    setIdScanStatus('complete');
    setIdScanMessage('');
    const firstSide = otherIDSideRef.current;
    otherIDSideRef.current = null;
    const combined = firstSide && firstSide.idTypeId === idType.id ? mergeIDSides(firstSide, scanned) : scanned;
    setScannedIDReview({ ...combined, imageUrl: URL.createObjectURL(image), fieldCount: countScannedFields(combined), idTypeName: idType.name, idTypeId: idType.id });
  };

  const canvasToBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));

  // Live camera: called automatically once the frame is steady and sharp.
  // Returns true when enough was read; false keeps the camera open to try again.
  const handleCameraCapture = async (canvas) => {
    const idType = getIDType(selectedIDType);
    if (!idType) return false;
    setIdScanStatus('scanning');
    idScanActiveRef.current = true;
    setIdScanProgress(0);
    try {
      const scanned = await readIDImage(canvas, idType);
      // Only accept a frame where both names read cleanly; otherwise keep the camera going.
      // A DeepIDV result is always shown, because every retry would be another paid scan.
      if (scanned.source !== 'deepidv' && (!scanned.firstName || !scanned.lastName)) {
        setIdScanStatus('idle');
        setIdScanMessage('');
        return false;
      }
      const blob = await canvasToBlob(canvas);
      setCameraOpen(false);
      showScannedIDReview(scanned, blob, idType);
      return true;
    } catch {
      setIdScanStatus('idle');
      setIdScanMessage('');
      return false;
    } finally {
      idScanActiveRef.current = false;
    }
  };

  // Field errors for registration. A message shows after the user leaves the field
  // or presses the step's button, so nobody sees red before they have typed anything.
  const [regTouched, setRegTouched] = useState({});
  const [regSubmitted, setRegSubmitted] = useState({ 1: false, 2: false });
  const touchRegField = (name) => setRegTouched((touched) => (touched[name] ? touched : { ...touched, [name]: true }));
  const regEmailClean = regEmail.trim().toLowerCase();
  const nameProblem = (value, label) => {
    if (!value.trim()) return `Enter your ${label}.`;
    if (/\d/.test(value)) return `Your ${label} cannot contain numbers.`;
    return '';
  };
  const regErrors = {
    firstName: nameProblem(firstName, 'first name'),
    lastName: nameProblem(lastName, 'last name'),
    municipality: municipality ? '' : 'Select your city or municipality.',
    barangay: barangay ? '' : municipality ? 'Select your barangay.' : 'Select a city first, then your barangay.',
    birthdate: !birthdate
      ? 'Enter your birthday.'
      : birthdate > todayStr
        ? 'Your birthday cannot be in the future.'
        : birthdate > maxDate
          ? 'You must be at least 13 years old to register.'
          : birthdate < minDate
            ? 'Please check the year of your birthday.'
            : '',
    email: !regEmailClean
      ? 'Enter your email address.'
      : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(regEmailClean) ? '' : 'Enter a valid email, like name@example.com.',
    otp: /^\d{6}$/.test(registrationOtp) ? '' : 'Enter the 6-digit code sent to your email.',
    password: !regPassword ? 'Create a password.' : regPassword.length < 6 ? 'Use at least 6 characters.' : '',
    confirmPassword: !confirmPassword ? 'Re-enter your password.' : confirmPassword !== regPassword ? 'Passwords do not match.' : '',
  };
  // A wrong birthday shows right away, since the date picker gives no other feedback.
  const regFieldError = (name, step) => {
    const message = regErrors[name];
    if (!message) return '';
    if (regTouched[name] || regSubmitted[step]) return message;
    if (name === 'birthdate' && birthdate) return message;
    return '';
  };
  // Field ids in screen order, used to move focus to the first field that needs fixing.
  const regFieldIds = {
    firstName: regFirstNameId,
    lastName: regLastNameId,
    municipality: regMunicipalityId,
    barangay: 'reg-barangay',
    birthdate: regBirthdateId,
    email: regEmailId,
    otp: 'registration-otp',
    password: regPasswordId,
    confirmPassword: regConfirmPasswordId,
  };
  const firstInvalidRegField = (step) => {
    const fields = step === 1
      ? ['firstName', 'lastName', 'municipality', 'barangay', 'birthdate']
      : ['email', ...(hasOtpForCurrentEmail ? ['otp'] : []), 'password', 'confirmPassword'];
    return fields.find((name) => regErrors[name]);
  };
  const focusRegField = (name) => window.setTimeout(() => document.getElementById(regFieldIds[name])?.focus(), 0);

  const selectIDType = (typeId) => {
    otherIDSideRef.current = null;
    setSelectedIDType(typeId);
    setIdScanStatus('idle');
    setIdScanMessage('');
  };

  // Open the best available camera scanner: BlinkID when a licence key is set, otherwise the built-in one.
  const openIDCamera = () => {
    setIdScanStatus('idle');
    setIdScanMessage('');
    deepIdvTriedRef.current = false;
    // DeepIDV reads the photo from the built-in camera, so it takes priority over BlinkID.
    if (blinkIdLicenseKey && !deepIdvEnabled) setBlinkIdOpen(true);
    else setCameraOpen(true);
  };

  const handleBlinkIdResult = (mapped) => {
    const idType = getIDType(selectedIDType);
    setBlinkIdOpen(false);
    const municipality = mapped.address ? parseIDText(mapped.address, municipalityOptions).municipality : null;
    const scanned = {
      firstName: mapped.firstName,
      middleName: mapped.middleName,
      lastName: mapped.lastName,
      nameExtension: mapped.nameExtension,
      birthdate: mapped.birthdate,
      municipality,
      barangay: '',
      source: 'blinkid',
    };
    setIdScanProgress(100);
    setIdScanStatus('complete');
    setIdScanMessage('');
    setScannedIDReview({ ...scanned, imageUrl: '', fieldCount: countScannedFields(scanned), idTypeName: idType?.name || mapped.documentName });
  };

  const handleBlinkIdError = (error) => {
    console.error('BlinkID could not scan the ID.', error);
    setBlinkIdOpen(false);
    setIdScanStatus('error');
    setIdScanMessage('The ID scanner could not finish. Switching to the basic scanner.');
    setCameraOpen(true);
  };

  // Live camera, QR IDs: the QR was decoded from a video frame.
  const handleCameraQR = async (rawValue, frameCanvas) => {
    const idType = getIDType(selectedIDType);
    const fromQR = parsePhilSysQR(rawValue);
    if (!idType || !fromQR) return false;
    const blob = frameCanvas ? await canvasToBlob(frameCanvas) : null;
    setCameraOpen(false);
    if (blob) {
      showScannedIDReview({ ...fromQR, municipality: null, barangay: '', source: 'qr' }, blob, idType);
    } else {
      setScannedIDReview({ ...fromQR, municipality: null, barangay: '', source: 'qr', imageUrl: '', fieldCount: countScannedFields(fromQR), idTypeName: idType.name });
      setIdScanStatus('complete');
    }
    return true;
  };

  const acceptScannedIDReview = () => {
    if (!scannedIDReview) return;
    if (scannedIDReview.firstName) setFirstName(scannedIDReview.firstName);
    if (scannedIDReview.middleName) setMiddleName(scannedIDReview.middleName);
    if (scannedIDReview.lastName) setLastName(scannedIDReview.lastName);
    if (scannedIDReview.nameExtension) setNameExtension(scannedIDReview.nameExtension);
    if (scannedIDReview.birthdate) setBirthdate(scannedIDReview.birthdate);
    if (scannedIDReview.municipality) {
      setMunicipality(scannedIDReview.municipality.name);
      setSelectedCityCode(scannedIDReview.municipality.code);
    }
    // No barangay label on the ID: look for one of the city's barangays in the address once they load.
    const barangayHint = scannedIDReview.barangay || scannedIDReview.addressText;
    if (barangayHint) setPendingScannedBarangay(barangayHint);
    otherIDSideRef.current = null;
    setIdScanMessage(scannedIDReview.fieldCount ? 'Scanned details added. Review and edit each field before continuing.' : 'No details were detected. Enter them manually or scan a clearer image.');
    setScannedIDReview(null);
  };

  // Handle Login Submission
  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!firebaseConfigured) {
      setErrorMsg('Firebase is not configured. Add the project values to .env.local first.');
      return;
    }
    const email = loginEmail.trim();
    if (!email && !loginPassword) {
      setErrorMsg('Enter your email address and password to sign in.');
      return;
    }
    if (!email) {
      setErrorMsg('Enter your email address to sign in.');
      return;
    }
    if (!loginPassword) {
      setErrorMsg('Enter your password to sign in.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    setAuthLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email, loginPassword);
      setSuccessMsg('Successfully logged in. Welcome back.');
      setCurrentView('dashboard');
    } catch (error) {
      setErrorMsg(getFirebaseErrorMessage(error));
    } finally {
      setAuthLoading(false);
    }
  };

  // Handle Register Step 1 Validation
  const handleNextRegisterStep = (e) => {
    e.preventDefault();
    setErrorMsg('');
    setRegSubmitted((submitted) => ({ ...submitted, 1: true }));
    const invalidField = firstInvalidRegField(1);
    if (invalidField) {
      focusRegField(invalidField);
      return;
    }
    if (!firstName.trim()) {
      setErrorMsg('Enter your first name to continue.');
      return;
    }
    if (!lastName.trim()) {
      setErrorMsg('Enter your last name to continue.');
      return;
    }
    if (!birthdate) {
      setErrorMsg('Enter your date of birth to continue.');
      return;
    }
    if (!municipality) {
      setErrorMsg('Select your city or municipality to continue.');
      return;
    }
    if (!barangay) {
      setErrorMsg('Select your barangay to continue.');
      return;
    }

    if (birthdate > todayStr) {
      setErrorMsg('Birthdate cannot be in the future (advance date).');
      return;
    }
    if (birthdate > maxDate) {
      setErrorMsg('You must be at least 13 years old to create an account.');
      return;
    }
    if (birthdate < minDate) {
      setErrorMsg('Birthdate cannot be older than 120 years before today.');
      return;
    }

    setRegisterStep(2);
  };

  // A complete-looking address: something@domain.tld with a TLD of 2+ letters, so a half-typed
  // "juan@gmail.c" does not get a code (each send counts against the hourly limit).
  const isCompleteEmail = (value) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(value);

  // Send the code on its own once the person has finished typing a valid email:
  // when they leave the field, or after a short pause in typing.
  const autoSendRegistrationOtp = () => {
    const email = regEmail.trim().toLowerCase();
    if (!firebaseConfigured || !registrationOtpApiUrl || otpSending || authLoading) return;
    if (!isCompleteEmail(email) || otpSentEmails[email] || autoOtpEmailsRef.current.has(email)) return;
    handleSendRegistrationOtp();
  };

  const handleSendRegistrationOtp = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    if (!firebaseConfigured) {
      setErrorMsg('Email verification is not configured yet. Add the Firebase values to .env.local.');
      return;
    }
    const email = regEmail.trim().toLowerCase();
    if (!email) {
      setErrorMsg('Enter your email address before requesting a verification code.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setErrorMsg('Enter a valid email address before requesting a verification code.');
      return;
    }

    setOtpSending(true);
    setOtpFailedFor('');
    try {
      await callRegistrationOtpApi('send-otp', { email });
      const sentAt = Date.now();
      setOtpSentEmails((sent) => ({ ...sent, [email]: sentAt }));
      setOtpClock(sentAt);
      setRegistrationOtp('');
      setSuccessMsg(`A six-digit verification code was sent to ${email}.`);
    } catch (error) {
      setOtpFailedFor(email);
      autoOtpEmailsRef.current.add(email);
      setErrorMsg(getFirebaseErrorMessage(error));
    } finally {
      setOtpSending(false);
    }
  };

  // Typing pause: send the code 1.5 s after the last keystroke in the email field.
  useEffect(() => {
    if (registerStep !== 2) return undefined;
    const timer = window.setTimeout(autoSendRegistrationOtp, 1500);
    return () => window.clearTimeout(timer);
    // Only a change of email or step restarts the pause timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regEmail, registerStep]);

  // Tick once a second while the resend countdown runs.
  const otpResendWait = Math.max(0, Math.ceil((otpSentAt + 60000 - otpClock) / 1000));
  useEffect(() => {
    if (!otpSentAt || Date.now() - otpSentAt >= 60000) return undefined;
    const timer = window.setInterval(() => setOtpClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [otpSentAt, otpClock]);

  // Handle Register Final Submission
  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setRegSubmitted((submitted) => ({ ...submitted, 2: true }));
    const invalidField = firstInvalidRegField(2);
    if (invalidField) {
      focusRegField(invalidField);
      return;
    }
    if (!firebaseConfigured) {
      setErrorMsg('Firebase is not configured. Add the project values to .env.local first.');
      return;
    }
    const email = regEmail.trim().toLowerCase();
    if (!email) {
      setErrorMsg('Enter your email address to create an account.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (!regPassword) {
      setErrorMsg('Create a password to continue.');
      return;
    }
    if (!confirmPassword) {
      setErrorMsg('Confirm your password to continue.');
      return;
    }
    if (regPassword !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    if (regPassword.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (!otpSentEmails[email]) {
      setErrorMsg('Send a verification code to this email address before registering.');
      return;
    }
    if (!/^\d{6}$/.test(registrationOtp)) {
      setErrorMsg('Enter the six-digit verification code sent to your email.');
      return;
    }

    setAuthLoading(true);
    try {
      const result = await callRegistrationOtpApi('register', {
        email,
        code: registrationOtp,
        password: regPassword,
        firstName,
        middleName,
        lastName,
        nameExtension,
        birthdate,
        municipality,
        barangay,
      });
      await signInWithCustomToken(auth, result.customToken);
      setOtpSentEmails({});
      setRegistrationOtp('');
      setSuccessMsg('Your email is verified and your account is ready. Welcome to Amanung Siswan.');
      setCurrentView('dashboard');
    } catch (error) {
      setErrorMsg(getFirebaseErrorMessage(error));
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    setErrorMsg('');
    try {
      if (firebaseConfigured) await signOut(auth);
    } catch (error) {
      setErrorMsg(getFirebaseErrorMessage(error));
      return;
    }
    setUser(null);
    setCurrentView('auth');
    setAuthTab('login');
    setRegisterStep(1);
    setLoginEmail('');
    setLoginPassword('');
    setFirstName('');
    setMiddleName('');
    setLastName('');
    setNameExtension('');
    setBirthdate('');
    setMunicipality('');
    setSelectedCityCode('');
    setBarangay('');
    setRegEmail('');
    setRegPassword('');
    setConfirmPassword('');
    setRegistrationOtp('');
    setOtpSentEmails({});
    setSuccessMsg('');
  };

  const guestFeatures = [
    { id: 'dictionary', title: 'Kapampangan dictionary', icon: BookOpen, image: '/features/dictionary.jpg', imageAlt: 'Kulitan script book about the indigenous Kapampangan writing system', summary: 'Look up community-built words with translations, parts of speech, and examples.', sample: 'Mapaldit means very hot or intense. “Mapaldit ya ing aldo ngeni.”' },
    { id: 'audio', title: 'Native audio archive', icon: Mic, image: '/features/audio.jpg', imageAlt: 'Audio waveform representing recorded Kapampangan speech', summary: 'Explore recordings that help preserve pronunciation and regional speech.', sample: 'Listen to native speakers pronounce entries and contribute a recording after joining.' },
    { id: 'community', title: 'Community contributions', icon: Users, image: '/features/community.jpg', imageAlt: 'A community discussion about Kapampangan language and culture', summary: 'See how speakers add words, review definitions, and improve shared entries.', sample: 'Every entry can be reviewed, discussed, and strengthened by the community.' },
    { id: 'learning', title: 'Lessons and streaks', icon: Flame, image: '/features/streak.jpg', imageAlt: 'Bright flame symbolizing a daily learning streak', summary: 'Build a daily learning habit with short vocabulary practice and progress rewards.', sample: 'Daily lessons, streaks, badges, and a cultural companion keep learning moving.' },
  ];

  const leaderboardEntries = [
    { name: 'Maria M. Santos', barangay: 'San Fernando', weekly: 1860, allTime: 8240, streak: 28 },
    { name: 'Renato D. Garcia', barangay: 'Angeles City', weekly: 1540, allTime: 6970, streak: 19 },
    { name: 'Lourdes P. David', barangay: 'Mexico', weekly: 1280, allTime: 5820, streak: 14 },
    { name: 'Joel C. Reyes', barangay: 'Mabalacat', weekly: 940, allTime: 4360, streak: 11 },
    { name: 'Ana R. Dizon', barangay: 'Guagua', weekly: 760, allTime: 3910, streak: 8 },
    { name: `${user?.first_name || 'You'} ${user?.last_name || ''}`.trim(), barangay: user?.municipality || 'Your community', weekly: Math.max(0, Math.round((user?.total_points || 0) * 0.35)), allTime: user?.total_points || 0, streak: user?.current_streak || 0, isCurrentUser: true },
  ].sort((first, second) => second[leaderboardPeriod] - first[leaderboardPeriod]);

  return (
    <div className="app-shell min-h-screen bg-[#f2f4f7] text-slate-900 antialiased" data-theme={theme}>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-[76px] max-w-7xl items-center justify-between gap-6 px-6 lg:px-10">
          <button onClick={() => setCurrentView('auth')} className="flex items-center gap-3 text-left" aria-label="Amanung Siswan home">
            <img src="/amanung-siswan-logo.svg" alt="" className="h-11 w-auto" />
            <span className="brand-name hidden text-lg font-extrabold text-[#0b1f32] sm:inline">Amanung Siswan</span>
          </button>
          <nav className="flex items-center gap-1 sm:gap-4" aria-label="Main navigation">
{/* The item for the page being shown is highlighted. */}
            {[
              { id: 'features', active: currentView === 'features', onClick: () => setCurrentView('features'), short: 'Features', label: 'Explore features' },
              { id: 'login', active: currentView === 'auth' && authTab === 'login', onClick: () => { setCurrentView('auth'); switchAuthTab('login'); }, short: 'Log in', label: 'Log in' },
              { id: 'register', active: currentView === 'auth' && authTab === 'register', onClick: () => { setCurrentView('auth'); switchAuthTab('register'); }, short: 'Join', label: 'Create account' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                aria-current={item.active ? 'page' : undefined}
                className={`nav-link rounded-md px-2.5 py-2.5 text-xs font-semibold transition sm:px-4 sm:text-sm ${item.active ? 'is-active' : ''}`}
              >
                <span className="sm:hidden">{item.short}</span><span className="hidden sm:inline">{item.label}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              className="theme-toggle flex items-center gap-2 rounded-md border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 sm:text-sm"
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            >
              {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
              <span className="hidden sm:inline">{theme === 'light' ? 'Dark' : 'Light'} mode</span>
            </button>
          </nav>
        </div>
      </header>

        {/* Global Feedback Banner */}
        {errorMsg && (
          <div className="feedback-banner feedback-banner-error px-6 py-3 flex items-center justify-between text-sm animate-shake" role="alert" aria-live="assertive">
            <span className="flex items-center gap-2 font-medium"><ShieldAlert size={16} aria-hidden="true" /> {errorMsg}</span>
            <button onClick={() => setErrorMsg('')} className="feedback-banner-dismiss px-1 font-bold" aria-label="Dismiss error message">×</button>
          </div>
        )}
        {successMsg && (
          <div className="feedback-banner feedback-banner-success px-6 py-3 flex items-center justify-between text-sm animate-fade-in" role="status" aria-live="polite">
            <span className="flex items-center gap-2 font-medium"><CheckCircle size={16} aria-hidden="true" /> {successMsg}</span>
          </div>
        )}

        {/* Dynamic View Rendering */}
      <main>
          
          {currentView === 'features' && (
            <section className="guest-feature-page mx-auto max-w-7xl px-6 py-12 lg:px-10 lg:py-16">
              {/* Hero: each line flips up into place in 3D, then the block tilts gently toward the pointer. */}
              <div className="hero-3d max-w-4xl" onPointerMove={tiltHero} onPointerLeave={resetHeroTilt}>
                <div ref={heroTiltRef} className="hero-3d-tilt">
                  <p className="hero-3d-line mb-4 pt-10 text-sm font-bold uppercase tracking-[0.2em] text-[#ff5722] sm:text-base" style={{ '--hero-delay': '0ms' }}>
                    {/* A little carabao walks back and forth along the top of this label. */}
                    <span className="eyebrow-walk">
                      <WalkingCarabao />
                      Open to everyone
                    </span>
                  </p>
                  <h1 className="hero-3d-title text-5xl font-black leading-[1.02] text-[#0b1f32] sm:text-6xl lg:text-7xl">
                    <span className="hero-3d-line" style={{ '--hero-delay': '120ms' }}>Discover the language.</span>
                    <span className="hero-3d-line" style={{ '--hero-delay': '260ms' }}>Keep it living.</span>
                  </h1>
                  <p className="hero-3d-line mt-6 max-w-2xl text-lg leading-8 text-slate-600 sm:text-xl sm:leading-9" style={{ '--hero-delay': '420ms' }}>Explore Amanung Siswan before creating an account. Choose a feature to see what the community is building.</p>
                </div>
              </div>
              {/* Same cards as before, sliding to the left in a continuous loop.
                  The set is repeated once so the loop has no gap; the copy is hidden from screen readers. */}
              <div className="feature-marquee mt-10">
                <div className="feature-marquee-track">
                  {[...guestFeatures, ...guestFeatures].map((feature, index) => {
                    const FeatureIcon = feature.icon;
                    const isCopy = index >= guestFeatures.length;
                    return (
                      <button
                        key={`${feature.id}-${index}`}
                        type="button"
                        onClick={() => setSelectedGuestFeature(feature.id)}
                        aria-hidden={isCopy || undefined}
                        tabIndex={isCopy ? -1 : 0}
                        className={`guest-feature-card feature-marquee-card min-h-64 overflow-hidden rounded-lg border text-left transition ${selectedGuestFeature === feature.id ? 'border-[#ffcc00] bg-white shadow-md ring-1 ring-[#ffcc00]' : 'border-slate-200 bg-white hover:border-slate-400'}`}
                      >
                        <div className="feature-card-image-wrap">
                          <img src={feature.image} alt={isCopy ? '' : feature.imageAlt} className="feature-card-image" draggable="false" />
                          <span className="feature-card-icon"><FeatureIcon size={16} /></span>
                        </div>
                        <span className="feature-card-title block px-4 pt-4 text-base font-bold text-[#0b1f32]">{feature.title}</span>
                        <span className="feature-card-summary mt-2 block px-4 pb-5 text-sm leading-6 text-slate-600">{feature.summary}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Shown instead of the carousel when the user prefers reduced motion. */}
              <div className="feature-grid-static mt-10 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {guestFeatures.map((feature) => {
                  const FeatureIcon = feature.icon;
                  return (
                    <button key={feature.id} onClick={() => setSelectedGuestFeature(feature.id)} className={`guest-feature-card min-h-64 overflow-hidden rounded-lg border text-left transition ${selectedGuestFeature === feature.id ? 'border-[#ffcc00] bg-white shadow-md ring-1 ring-[#ffcc00]' : 'border-slate-200 bg-white hover:border-slate-400'}`}>
                      <div className="feature-card-image-wrap">
                        <img src={feature.image} alt={feature.imageAlt} className="feature-card-image" />
                        <span className="feature-card-icon"><FeatureIcon size={16} /></span>
                      </div>
                      <span className="feature-card-title block px-4 pt-4 text-base font-bold text-[#0b1f32]">{feature.title}</span>
                      <span className="feature-card-summary mt-2 block px-4 pb-5 text-sm leading-6 text-slate-600">{feature.summary}</span>
                    </button>
                  );
                })}
              </div>
              {guestFeatures.filter((feature) => feature.id === selectedGuestFeature).map((feature) => (
                <div key={feature.id} className="feature-preview mt-6 grid overflow-hidden rounded-lg bg-[#0b1f32] text-white md:grid-cols-[minmax(260px,0.85fr)_1.15fr]">
                  <img src={feature.image} alt={feature.imageAlt} className="feature-preview-image" />
                  <div className="feature-preview-copy flex flex-col justify-center px-6 py-7 sm:px-8 lg:px-10">
                    <p className="text-sm font-bold uppercase tracking-widest text-[#ffcc00]">Feature preview</p>
                    <h2 className="mt-2 text-2xl font-bold">{feature.title}</h2>
                    <p className="feature-preview-sample mt-3 max-w-xl leading-7 text-slate-200">{feature.sample}</p>
                    {/* On hover or keyboard focus the button lifts in 3D and a little carabao peeks out beside it. */}
                    <span className="join-pet-wrap mt-6 w-full sm:w-auto sm:self-start">
                      <CarabaoPet />
                      <button onClick={() => { setCurrentView('auth'); setAuthTab('register'); setRegisterStep(1); }} className="join-button w-full rounded-md bg-[#ffcc00] px-6 py-3 font-bold text-[#0b1f32] sm:w-auto">Join the community</button>
                    </span>
                  </div>
                </div>
              ))}
            </section>
          )}

          {blinkIdOpen && (
            <BlinkIdScanner
              onResult={handleBlinkIdResult}
              onError={handleBlinkIdError}
              onClose={() => { setBlinkIdOpen(false); setIdScanStatus('idle'); setIdScanMessage(''); }}
            />
          )}

          {cameraOpen && getIDType(selectedIDType) && (
            <IDCameraScanner
              idType={getIDType(selectedIDType)}
              busy={idScanStatus === 'scanning'}
              busyMessage={idScanMessage}
              progress={idScanProgress}
              onCapture={handleCameraCapture}
              onQRData={handleCameraQR}
              onClose={() => { setCameraOpen(false); setIdScanStatus('idle'); setIdScanMessage(''); }}
              onUploadInstead={() => { setCameraOpen(false); window.setTimeout(() => idFileInputRef.current?.click(), 0); }}
            />
          )}

          {/* ================= VIEW 2: AUTHENTICATION (LOGIN & REGISTER - FIGMA EXACT MATCH) ================= */}
          {currentView === 'auth' && (
            <div className="auth-backdrop">
            <div className="auth-view mx-auto grid min-h-[calc(100vh-77px)] w-full max-w-7xl grid-cols-1 bg-[#0b1f32] text-slate-900 lg:grid-cols-2">
              
              <section className="flex flex-col justify-between px-6 py-8 text-white sm:px-12 sm:py-10 lg:px-16 lg:py-14">
                <div>
                <img
                  src="/amanung-siswan-logo.svg"
                  alt="Amanung Siswan Kapampangan, learn the language"
                  className="auth-brand-logo mb-6 h-28 w-auto sm:mb-8 sm:h-36"
                />
                <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#ffcc00]">Kapampangan language & culture</p>
                <h1 className="mt-4 max-w-xl text-4xl font-black leading-tight sm:text-5xl">Keep our words alive, together.</h1>
                <p className="mt-5 max-w-xl text-base leading-7 text-slate-300">A shared place to learn Kapampangan, record native pronunciations, and grow a living community dictionary.</p>
                </div>
                <div className="mt-12 hidden gap-4 sm:grid sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
                  {guestFeatures.slice(0, 3).map((feature) => {
                    const FeatureIcon = feature.icon;
                    return (
                      <button key={feature.id} onClick={() => { setSelectedGuestFeature(feature.id); setCurrentView('features'); }} className="flex items-start gap-3 border-t border-white/15 py-4 text-left transition hover:border-[#ffcc00]">
                        <FeatureIcon className="mt-0.5 shrink-0 text-[#ffcc00]" size={19} />
                        <span><span className="block text-sm font-bold">{feature.title}</span><span className="mt-1 block text-xs leading-5 text-slate-300">Explore as a guest</span></span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="auth-form-panel flex items-center justify-center bg-white px-6 py-10 sm:px-10 lg:px-14">
                <div className="auth-card w-full max-w-xl">
                  <div className="mb-8">
                    <p className="auth-panel-eyebrow text-sm font-bold uppercase tracking-[0.16em]">Welcome to Amanung Siswan</p>
                    <h2 className="mt-2 text-3xl font-extrabold text-[#0b1f32]">{authTab === 'login' ? 'Log in to continue' : 'Create your account'}</h2>
                    <p className="mt-2 text-sm text-slate-600">{authTab === 'login' ? 'Pick up where your learning left off.' : 'Join speakers preserving Kapampangan.'}</p>
                  </div>

                  <div className="auth-tabs relative mb-7 flex w-full rounded-md bg-slate-100 p-1" role="tablist" aria-label="Log in or register">
                  {/* Dark pill that slides under the active tab. */}
                  <span
                    aria-hidden="true"
                    key={authTab}
                    className={`auth-tab-pill pointer-events-none absolute bottom-1 left-1 top-1 rounded bg-[#0b1f32] shadow-sm ${authTabMotion === `to-${authTab}` ? authTabMotion : ''}`}
                    style={{ transform: authTab === 'register' ? 'translateX(100%)' : 'translateX(0)' }}
                  />
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authTab === 'login'}
                    onClick={() => switchAuthTab('login')}
                    className={`auth-tab relative z-10 flex-1 rounded py-3 text-sm font-bold ${authTab === 'login' ? 'text-white' : 'text-[#0b1f32] hover:bg-white/60'}`}
                  >
                    LOGIN
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={authTab === 'register'}
                    onClick={() => switchAuthTab('register')}
                    className={`auth-tab relative z-10 flex-1 rounded py-3 text-sm font-bold ${authTab === 'register' ? 'text-white' : 'text-[#0b1f32] hover:bg-white/60'}`}
                  >
                    REGISTER
                  </button>
                </div>

              {/* Form Content Container: both forms stay mounted and turn like two faces of a cube. */}
              <div className="auth-stage" style={authPaneHeights[authTab] ? { height: authPaneHeights[authTab] + 48 } : undefined}>
              <div className="auth-stage-grid" style={authPaneHeights.width ? { '--auth-depth': `${Math.round(authPaneHeights.width / 2)}px` } : undefined}>
                
                {/* LOGIN FORM */}
                <div ref={loginPaneRef} className={`auth-pane auth-pane-login ${authTab === 'login' ? 'is-active' : 'is-hidden'}`} aria-hidden={authTab !== 'login'} inert={authTab !== 'login' ? '' : undefined}>
                  <form onSubmit={handleLogin} noValidate className="max-w-lg space-y-5">
                    <div className="space-y-1">
                          <label htmlFor={loginEmailId} className="mb-2 block text-sm font-bold text-slate-700">Email Address</label>
                      <div className="relative">
                        <Mail className="absolute left-3.5 top-3.5 text-slate-400" size={16} />
                        <input 
                          id={loginEmailId}
                          type="email" 
                          required
                          autoComplete="email"
                          placeholder="name@example.com"
                          value={loginEmail}
                          onChange={(e) => setLoginEmail(e.target.value)}
                          className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-3 pl-10 pr-4 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                          <label htmlFor={loginPasswordId} className="mb-2 block text-sm font-bold text-slate-700">Password</label>
                      <div className="relative">
                        <Lock className="absolute left-3.5 top-3.5 text-slate-400" size={16} />
                        <input 
                          id={loginPasswordId}
                          type={showLoginPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          placeholder="••••••••"
                          value={loginPassword}
                          onChange={(e) => setLoginPassword(e.target.value)}
                          className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-3 pl-10 pr-10 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                        />
                        <button 
                          type="button" 
                          onClick={() => setShowLoginPassword(!showLoginPassword)}
                          className="absolute right-3.5 top-3.5 text-slate-400 hover:text-slate-600"
                        >
                          {showLoginPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                      </div>
                    </div>

                    <div className="pt-4">
                          <button 
                        type="submit"
                        disabled={authLoading}
                        className="w-full rounded-md bg-[#ffcc00] py-3.5 text-sm font-extrabold uppercase tracking-wider text-[#0b1f32] shadow-sm transition hover:bg-[#ffd84d] active:scale-[0.99] disabled:cursor-wait disabled:opacity-70"
                      >
                        {authLoading ? 'Signing in...' : 'Login'}
                      </button>
                    </div>

                  </form>
                </div>

                {/* MULTI-STEP REGISTER FORM */}
                <div ref={registerPaneRef} className={`auth-pane auth-pane-register ${authTab === 'register' ? 'is-active' : 'is-hidden'}`} aria-hidden={authTab !== 'register'} inert={authTab !== 'register' ? '' : undefined}>
                  <div>
                    {/* Step Indicator */}
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Step {registerStep} of 2 · {registerStep === 1 ? 'Your details' : 'Your account'}</span>
                      <div className="flex gap-1.5">
                        <div className={`w-6 h-1.5 rounded-full ${registerStep === 1 ? 'bg-[#ffcc00]' : 'bg-slate-300'}`}></div>
                        <div className={`w-6 h-1.5 rounded-full ${registerStep === 2 ? 'bg-[#ffcc00]' : 'bg-slate-300'}`}></div>
                      </div>
                    </div>

                    {registerStep === 1 && !scannedIDReview && (
                      <div className={`id-scan-panel mb-5 rounded-lg border ${idPanelOpen ? 'is-open' : ''}`}>
                        {/* Collapsed by default: scanning is optional, so it should not push the form down. */}
                        <button
                          type="button"
                          onClick={() => setIdPanelOpen((open) => !open)}
                          aria-expanded={idPanelOpen}
                          aria-controls="id-scan-panel-body"
                          className="id-panel-toggle flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                        >
                          <span className="flex min-w-0 items-center gap-3">
                            <span className="id-panel-icon grid h-8 w-8 shrink-0 place-items-center rounded-full"><Camera size={15} /></span>
                            <span className="min-w-0">
                              <span className="block text-sm font-bold text-[#0b1f32]">Have an ID? Scan to fill in faster</span>
                              <span className="block text-[11px] text-slate-600">Optional · fills in your name and birthday</span>
                            </span>
                          </span>
                          <ChevronDown size={18} className={`shrink-0 text-slate-500 transition-transform duration-200 ${idPanelOpen ? 'rotate-180' : ''}`} />
                        </button>

                        {idPanelOpen && (
                        <div id="id-scan-panel-body" className="id-panel-body border-t px-4 pb-4 pt-3">
                        <fieldset disabled={idScanStatus === 'scanning'}>
                          <legend className="mb-2 text-xs font-bold text-slate-700">Pick your ID</legend>
                          {/* The four most common IDs as one-tap chips; the rest are in the dropdown below. */}
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {POPULAR_ID_CHIPS.map((chip) => (
                              <label key={chip.id} className={`id-chip ${selectedIDType === chip.id ? 'is-selected' : ''}`}>
                                <input
                                  type="radio"
                                  name="id-type"
                                  value={chip.id}
                                  checked={selectedIDType === chip.id}
                                  onChange={() => selectIDType(chip.id)}
                                  className="sr-only"
                                />
                                {chip.label}
                              </label>
                            ))}
                          </div>
                          <select
                            value={POPULAR_ID_CHIPS.some((chip) => chip.id === selectedIDType) ? '' : selectedIDType}
                            onChange={(event) => selectIDType(event.target.value)}
                            aria-label="Other valid IDs"
                            className={`id-other-select mt-2 w-full border px-3 py-2.5 text-xs font-semibold ${selectedIDType && !POPULAR_ID_CHIPS.some((chip) => chip.id === selectedIDType) ? 'is-selected' : ''}`}
                          >
                            <option value="">Other valid IDs</option>
                            {ID_TYPES.filter((type) => !POPULAR_ID_CHIPS.some((chip) => chip.id === type.id)).map((type) => (
                              <option key={type.id} value={type.id}>{type.name}</option>
                            ))}
                          </select>
                        </fieldset>

                        {getIDType(selectedIDType)?.hint && (
                          <p className="mt-3 text-[11px] leading-4 text-slate-600">{getIDType(selectedIDType).hint}</p>
                        )}

                        <button
                          type="button"
                          disabled={idScanStatus === 'scanning' || !selectedIDType}
                          onClick={openIDCamera}
                          className="id-scan-button mt-3 flex w-full items-center justify-center gap-2 rounded-md px-4 py-3 text-sm font-bold"
                        >
                          {idScanStatus === 'scanning' ? <RefreshCw size={16} className="animate-spin" /> : <Camera size={16} />}
                          {idScanStatus === 'scanning'
                            ? 'Scanning ID...'
                            : selectedIDType
                              ? `Scan ${POPULAR_ID_CHIPS.find((chip) => chip.id === selectedIDType)?.label || getIDType(selectedIDType).name}`
                              : 'Pick an ID above to scan'}
                        </button>
                        {selectedIDType && (
                          <p className="mt-2 text-center text-xs text-slate-600">
                            or{' '}
                            <button
                              type="button"
                              disabled={idScanStatus === 'scanning'}
                              onClick={() => idFileInputRef.current?.click()}
                              className="inline-flex items-center gap-1 font-bold text-[#0b1f32] underline underline-offset-2 disabled:opacity-50"
                            >
                              <Upload size={12} /> upload a photo
                            </button>
                            {!idScannerReady && <span className="block mt-1 text-[11px]">Preparing scanner...</span>}
                          </p>
                        )}
                        </div>
                        )}
                        <input
                          ref={idFileInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleIDScan}
                          className="sr-only"
                          aria-label="Choose or take a photo of your ID"
                        />
                        {idScanStatus === 'scanning' && (
                          <div className="mt-3" aria-label={`ID scan progress ${idScanProgress}%`}>
                            <div className="h-1.5 overflow-hidden rounded-full bg-sky-100">
                              <div className="h-full rounded-full bg-[#ffcc00] transition-all" style={{ width: `${idScanProgress}%` }} />
                            </div>
                          </div>
                        )}
                        {idScanMessage && (
                          <p aria-live="polite" className={`mt-2 text-xs ${idScanStatus === 'error' ? 'text-rose-700' : 'text-slate-600'}`}>
                            {idScanMessage}
                          </p>
                        )}
                      </div>
                    )}

                    {registerStep === 1 && scannedIDReview && (
                      <section className="id-review-card mb-4 rounded-md border p-4 sm:p-5">
                        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <p className="id-review-title text-sm font-bold text-[#0b1f32]">Review scanned details</p>
                            {scannedIDReview.idTypeName && <p className="mt-0.5 text-[11px] font-semibold text-slate-500">{scannedIDReview.idTypeName}</p>}
                            <p className="mt-1 text-xs leading-5 text-slate-600">Compare these suggestions with your ID. Nothing is added to the form until you confirm.</p>
                            {scannedIDReview.source === 'blinkid' && (
                              <p className="mt-2 text-xs font-semibold text-emerald-700">Read by the BlinkID scanner.</p>
                            )}
                            {scannedIDReview.source === 'deepidv' && (
                              <p className="mt-2 text-xs font-semibold text-emerald-700">Read by the DeepIDV scanner.</p>
                            )}
                            {scannedIDReview.source === 'qr' && (
                              <p className="mt-2 text-xs font-semibold text-emerald-700">Read from the ID's QR code.</p>
                            )}
                            {scannedIDReview.source === 'qr+text' && (
                              <p className="mt-2 text-xs font-semibold text-emerald-700">Name and birthday from the QR code, address from the front of the card.</p>
                            )}
                            {scannedIDReview.source === 'text' && (
                              <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800">
                                Read from the printed text, so some details may be wrong.
                                {getIDType(selectedIDType)?.method === 'qr'
                                  ? ' Scan the back of the card too: its QR code has your exact name and birthday.'
                                  : ' For better results, scan again with the ID filling the frame.'}
                              </p>
                            )}
                          </div>
                          <span className="rounded-full bg-[#fff4c1] px-2.5 py-1 text-[11px] font-bold text-[#0b1f32]">{scannedIDReview.fieldCount} detected</span>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-[minmax(160px,0.8fr)_1.2fr]">
                          {scannedIDReview.imageUrl ? (
                            <figure className="id-review-image overflow-hidden rounded-md border">
                              <img src={scannedIDReview.imageUrl} alt="Preview of the ID image you scanned" className="max-h-48 w-full object-contain" />
                            </figure>
                          ) : <div />}
                          <dl className="grid content-start grid-cols-2 gap-x-4 gap-y-3">
                            {[
                              ['First name', scannedIDReview.firstName],
                              ['Middle name', scannedIDReview.middleName],
                              ['Last name', scannedIDReview.lastName],
                              ['Name extension', scannedIDReview.nameExtension],
                              ['Date of birth', scannedIDReview.birthdate],
                              ['City / municipality', scannedIDReview.municipality?.name],
                              ['Barangay', scannedIDReview.barangay],
                            ].map(([label, value]) => (
                              <div key={label} className="min-w-0 border-b pb-2">
                                <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</dt>
                                <dd className={`id-review-value mt-1 break-words text-sm font-semibold ${value ? 'text-slate-800' : 'text-slate-400'}`}>{value || 'Not detected'}</dd>
                              </div>
                            ))}
                          </dl>
                        </div>

                        {getIDType(selectedIDType)?.method === 'qr' && (scannedIDReview.source === 'text' || (scannedIDReview.source === 'qr' && !scannedIDReview.municipality)) && (
                          <div className="id-other-side mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-dashed p-3">
                            <p className="min-w-0 flex-1 text-xs leading-5 text-slate-600">
                              {scannedIDReview.source === 'text'
                                ? 'Scan the back next: the QR code fixes any misread letters in your name.'
                                : 'Scan the front next to fill in your city and barangay.'}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                otherIDSideRef.current = scannedIDReview;
                                setScannedIDReview(null);
                                openIDCamera();
                              }}
                              className="id-scan-button rounded-md px-3.5 py-2 text-xs font-bold"
                            >
                              {scannedIDReview.source === 'text' ? 'Scan the back' : 'Scan the front'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                otherIDSideRef.current = scannedIDReview;
                                setScannedIDReview(null);
                                idFileInputRef.current?.click();
                              }}
                              className="text-xs font-semibold text-slate-600 underline underline-offset-2"
                            >
                              or upload a photo
                            </button>
                          </div>
                        )}

                        <div className="mt-5 flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              otherIDSideRef.current = null;
                              setScannedIDReview(null);
                              openIDCamera();
                            }}
                            className="rounded-md border border-slate-300 px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
                          >
                            Scan another ID
                          </button>
                          <button
                            type="button"
                            onClick={acceptScannedIDReview}
                            className="rounded-md bg-[#ffcc00] px-4 py-2.5 text-xs font-extrabold text-[#0b1f32] transition hover:bg-[#ffd84d]"
                          >
                            {scannedIDReview.fieldCount ? 'Use these details' : 'Continue manually'}
                          </button>
                        </div>
                      </section>
                    )}

                    {registerStep === 1 && !scannedIDReview && (
                      <form onSubmit={handleNextRegisterStep} noValidate className="space-y-5">
                        {/* Name */}
                        <fieldset className="space-y-3">
                          <legend className="register-group-label mb-2">Name</legend>
                          <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <label htmlFor={regFirstNameId} className="text-xs font-bold text-slate-700 block">First Name *</label>
                              <input
                                id={regFirstNameId}
                                onBlur={() => touchRegField('firstName')}
                                aria-invalid={Boolean(regFieldError('firstName', 1)) || undefined}
                                aria-describedby={regFieldError('firstName', 1) ? `${regFirstNameId}-error` : undefined}
                                type="text"
                                required
                                autoComplete="given-name"
                                placeholder="e.g. Juan"
                                value={firstName}
                                onChange={(e) => setFirstName(e.target.value)}
                                className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-2.5 px-3 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                              />
                              <FieldError id={`${regFirstNameId}-error`} message={regFieldError('firstName', 1)} />
                            </div>
                            <div className="space-y-1">
                              <label htmlFor={regLastNameId} className="text-xs font-bold text-slate-700 block">Last Name *</label>
                              <input
                                id={regLastNameId}
                                onBlur={() => touchRegField('lastName')}
                                aria-invalid={Boolean(regFieldError('lastName', 1)) || undefined}
                                aria-describedby={regFieldError('lastName', 1) ? `${regLastNameId}-error` : undefined}
                                type="text"
                                required
                                autoComplete="family-name"
                                placeholder="e.g. Dizon"
                                value={lastName}
                                onChange={(e) => setLastName(e.target.value)}
                                className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-2.5 px-3 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                              />
                              <FieldError id={`${regLastNameId}-error`} message={regFieldError('lastName', 1)} />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <label htmlFor={regMiddleNameId} className="text-xs font-bold text-slate-700 block">Middle Name</label>
                              <input
                                id={regMiddleNameId}
                                type="text"
                                autoComplete="additional-name"
                                placeholder="Optional"
                                value={middleName}
                                onChange={(e) => setMiddleName(e.target.value)}
                                className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-2.5 px-3 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                              />
                            </div>
                            <div className="space-y-1">
                              <SearchableLocationSelect
                                id={regExtensionId}
                                label="Suffix"
                                value={nameExtension}
                                options={[
                                  { code: 'Jr.', name: 'Jr.' },
                                  { code: 'Sr.', name: 'Sr.' },
                                  { code: 'II', name: 'II' },
                                  { code: 'III', name: 'III' },
                                  { code: 'IV', name: 'IV' },
                                  { code: 'V', name: 'V' },
                                ]}
                                placeholder="Optional"
                                loading={false}
                                disabled={false}
                                onSelect={(option) => setNameExtension(option.name)}
                              />
                            </div>
                          </div>
                        </fieldset>

                        {/* Address */}
                        <fieldset className="space-y-1">
                          <legend className="register-group-label mb-2">Address</legend>
                          <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                              <SearchableLocationSelect
                                id={regMunicipalityId}
                                label="City / Municipality *"
                                value={municipality}
                                options={municipalityOptions}
                                placeholder="Select city"
                                loading={!municipalityOptions.length}
                                disabled={!municipalityOptions.length}
                                required
                                error={regFieldError('municipality', 1)}
                                onSelect={(location) => {
                                  setSelectedCityCode(location.code);
                                  setMunicipality(location.name);
                                }}
                              />
                            </div>
                            <div className="space-y-1">
                              <SearchableLocationSelect
                                id="reg-barangay"
                                label="Barangay *"
                                value={barangay}
                                options={barangayOptions}
                                placeholder={selectedCityCode ? 'Select barangay' : 'Pick a city first'}
                                loading={locationLoading}
                                disabled={!selectedCityCode || locationLoading || !barangayOptions.length}
                                required
                                error={regFieldError('barangay', 1)}
                                onSelect={(location) => setBarangay(location.name)}
                              />
                            </div>
                          </div>
                          {locationError && <p className="text-xs text-rose-700">{locationError}</p>}
                        </fieldset>

                        {/* Birthday: the age rule is a quiet hint, and turns red only when the date breaks it. */}
                        <div className="space-y-1">
                          <label htmlFor={regBirthdateId} className="text-xs font-bold text-slate-700 block">Birthday *</label>
                          <div className="relative">
                            <Calendar className="absolute left-3.5 top-3 text-slate-400" size={16} />
                            <input
                              id={regBirthdateId}
                              type="date"
                              required
                              min={minDate}
                              max={maxDate}
                              value={birthdate}
                              onChange={(e) => setBirthdate(e.target.value)}
                              onBlur={() => touchRegField('birthdate')}
                              aria-describedby={regFieldError('birthdate', 1) ? `${regBirthdateId}-error` : `${regBirthdateId}-hint`}
                              aria-invalid={Boolean(regFieldError('birthdate', 1)) || undefined}
                              className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-2.5 pl-10 pr-3 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                          {regFieldError('birthdate', 1)
                            ? <FieldError id={`${regBirthdateId}-error`} message={regFieldError('birthdate', 1)} />
                            : <p id={`${regBirthdateId}-hint`} className="text-[11px] text-slate-500">You must be at least 13 years old.</p>}
                        </div>

                        <button
                          type="submit"
                          className="flex w-full items-center justify-center gap-2 rounded-md bg-[#ffcc00] py-3.5 text-sm font-extrabold uppercase tracking-wider text-[#0b1f32] shadow-sm transition hover:bg-[#ffd84d] active:scale-[0.99]"
                        >
                          Next Step <ArrowRight size={16} />
                        </button>
                      </form>
                    )}

                    {registerStep === 2 && (
                      <form onSubmit={handleRegisterSubmit} noValidate className="space-y-4">
                        <div className="space-y-1">
                          <label htmlFor={regEmailId} className="text-xs font-bold text-slate-700 block">Email Address *</label>
                          <div className="relative">
                            <Mail className="absolute left-3.5 top-3.5 text-slate-400" size={16} />
                            <input 
                              id={regEmailId}
                              onBlur={() => {
                                touchRegField('email');
                                autoSendRegistrationOtp();
                              }}
                              aria-invalid={Boolean(regFieldError('email', 2)) || undefined}
                              aria-describedby={regFieldError('email', 2) ? `${regEmailId}-error` : undefined}
                              type="email" 
                              required
                              autoComplete="email"
                              placeholder="name@example.com"
                              value={regEmail}
                              onChange={(e) => setRegEmail(e.target.value)}
                              className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-3 pl-10 pr-4 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                          <FieldError id={`${regEmailId}-error`} message={regFieldError('email', 2)} />
                          {/* No send button: the code goes out on its own once a complete email is typed. */}
                          <div className="otp-status mt-1.5 min-h-[18px] text-[11px]" aria-live="polite">
                            {otpSending ? (
                              <p className="inline-flex items-center gap-1.5 text-slate-500">
                                <RefreshCw size={12} className="animate-spin" aria-hidden="true" /> Sending a code to {regEmail.trim().toLowerCase()}...
                              </p>
                            ) : hasOtpForCurrentEmail ? (
                              <p className="otp-status-sent flex flex-wrap items-center gap-x-2">
                                <span className="inline-flex items-center gap-1.5"><CheckCircle size={12} aria-hidden="true" /> Code sent. Check your inbox.</span>
                                <button
                                  type="button"
                                  onClick={handleSendRegistrationOtp}
                                  disabled={authLoading || otpResendWait > 0}
                                  className="otp-resend-link font-semibold underline underline-offset-2 disabled:cursor-default disabled:no-underline disabled:opacity-70"
                                >
                                  {otpResendWait > 0 ? `Resend in ${otpResendWait}s` : 'Resend code'}
                                </button>
                              </p>
                            ) : otpFailedFor && otpFailedFor === regEmail.trim().toLowerCase() ? (
                              <button type="button" onClick={handleSendRegistrationOtp} disabled={authLoading} className="otp-resend-link font-semibold underline underline-offset-2">
                                The code was not sent. Try again
                              </button>
                            ) : null}
                          </div>
                          {(!firebaseConfigured || !registrationOtpApiUrl) && <p className="mt-1 text-[11px] text-rose-700">Configure Firebase and the registration Worker to enable email verification.</p>}
                        </div>

                        {hasOtpForCurrentEmail && (
                          <div className="space-y-1">
                            <label htmlFor="registration-otp" className="text-xs font-bold text-slate-700 block">Email verification code *</label>
                            <input
                              id="registration-otp"
                              onBlur={() => touchRegField('otp')}
                              aria-invalid={Boolean(regFieldError('otp', 2)) || undefined}
                              aria-describedby={regFieldError('otp', 2) ? 'registration-otp-error' : undefined}
                              type="text"
                              inputMode="numeric"
                              autoComplete="one-time-code"
                              pattern="[0-9]{6}"
                              maxLength={6}
                              required
                              placeholder="6-digit code"
                              value={registrationOtp}
                              onChange={(event) => setRegistrationOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                              className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-3 px-4 text-sm font-bold tracking-[0.2em] text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                            {regFieldError('otp', 2)
                              ? <FieldError id="registration-otp-error" message={regFieldError('otp', 2)} />
                              : <p className="text-[11px] text-slate-500">The code expires in 10 minutes.</p>}
                          </div>
                        )}

                        <div className="space-y-1">
                          <label htmlFor={regPasswordId} className="text-xs font-bold text-slate-700 block">Password *</label>
                          <div className="relative">
                            <Lock className="absolute left-3.5 top-3.5 text-slate-400" size={16} />
                            <input 
                              id={regPasswordId}
                              onBlur={() => touchRegField('password')}
                              aria-invalid={Boolean(regFieldError('password', 2)) || undefined}
                              aria-describedby={regFieldError('password', 2) ? `${regPasswordId}-error` : undefined}
                              type={showRegPassword ? 'text' : 'password'}
                              required
                              autoComplete="new-password"
                              placeholder="At least 6 characters"
                              value={regPassword}
                              onChange={(e) => setRegPassword(e.target.value)}
                              className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-3 pl-10 pr-10 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                            <button 
                              type="button" 
                              onClick={() => setShowRegPassword(!showRegPassword)}
                              className="absolute right-3.5 top-3.5 text-slate-400 hover:text-slate-600"
                            >
                              {showRegPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                            </button>
                          </div>
                          <FieldError id={`${regPasswordId}-error`} message={regFieldError('password', 2)} />
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={regConfirmPasswordId} className="text-xs font-bold text-slate-700 block">Confirm Password *</label>
                          <div className="relative">
                            <Lock className="absolute left-3.5 top-3.5 text-slate-400" size={16} />
                            <input 
                              id={regConfirmPasswordId}
                              onBlur={() => touchRegField('confirmPassword')}
                              aria-invalid={Boolean(regFieldError('confirmPassword', 2)) || undefined}
                              aria-describedby={regFieldError('confirmPassword', 2) ? `${regConfirmPasswordId}-error` : undefined}
                              type="password" 
                              required
                              autoComplete="new-password"
                              placeholder="Re-enter password"
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-3 pl-10 pr-4 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                          <FieldError id={`${regConfirmPasswordId}-error`} message={regFieldError('confirmPassword', 2)} />
                        </div>

                        <div className="flex gap-2 pt-4">
                          <button 
                            type="button"
                            onClick={() => setRegisterStep(1)}
                            className="register-back-button flex w-1/3 items-center justify-center gap-1 rounded-md border py-3 text-xs font-bold transition"
                          >
                            <ArrowLeft size={14} /> Back
                          </button>
                          <button 
                            type="submit"
                            disabled={authLoading || otpSending}
                            className="w-2/3 rounded-md bg-[#ffcc00] py-3 text-xs font-extrabold uppercase tracking-wider text-[#0b1f32] shadow-sm transition hover:bg-[#ffd84d] active:scale-[0.99] disabled:cursor-wait disabled:opacity-70"
                          >
                            {authLoading ? 'Creating account...' : 'Verify & Register'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>

                </div>
                </div>
                </div>
              </section>
            </div>
            </div>
          )}

          {/* ================= VIEW 3: POST-LOGIN DASHBOARD PREVIEW ================= */}
          {currentView === 'dashboard' && user && (
            <div className="flex-1 flex flex-col bg-slate-900 text-slate-100 overflow-y-auto">
              
              {/* Dashboard Header Bar */}
              <div className="bg-[#0b192c] p-4 border-b border-slate-800 flex items-center justify-between sticky top-0 z-20">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-amber-400 text-slate-950 font-black flex items-center justify-center text-sm shadow">
                    {user.first_name[0]}
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-amber-400">{user.first_name} {user.last_name}</h3>
                    <p className="text-[10px] text-slate-300 flex items-center gap-1"><MapPin size={10} /> {user.barangay ? `${user.barangay}, ${user.municipality}` : user.municipality}</p>
                  </div>
                </div>
                <button 
                  onClick={handleLogout}
                  className="p-2 bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 rounded-xl transition text-xs flex items-center gap-1"
                  title="Logout"
                >
                  <LogOut size={16} />
                </button>
              </div>

              <nav className="flex gap-2 overflow-x-auto border-b border-slate-800 bg-[#0b192c] px-4 py-3 sm:justify-center" aria-label="Dashboard navigation">
                {[
                  { id: 'home', label: 'Overview', icon: BookOpen },
                  { id: 'leaderboards', label: 'Leaderboards', icon: Trophy },
                  { id: 'profile', label: 'Profile', icon: User },
                ].map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDashboardTab(id)}
                    aria-current={dashboardTab === id ? 'page' : undefined}
                    className={`flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${dashboardTab === id ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:bg-slate-800 hover:text-white'}`}
                  >
                    <Icon size={15} />{label}
                  </button>
                ))}
              </nav>

              {/* Gamification Streak & Pet Banner (ERD entities: user_streaks, user_streak_pets) */}
              {dashboardTab === 'home' && <div className="p-4 space-y-4">
                <div className="bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-amber-600/20 border border-amber-500/30 p-4 rounded-2xl shadow-lg flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="p-3 bg-amber-500 text-slate-950 rounded-2xl shadow">
                      <Flame size={24} />
                    </div>
                    <div>
                      <h4 className="text-sm font-extrabold text-amber-400">{user.current_streak} Days Streak! 🔥</h4>
                      <p className="text-[10px] text-slate-300">Daily practice goal completed.</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-xs font-bold text-amber-300 bg-slate-900/60 px-2.5 py-1 rounded-full border border-amber-500/30">
                      {user.total_points} pts
                    </span>
                  </div>
                </div>

                {/* Streak Pet Companion Card */}
                <div className="bg-slate-800/80 border border-slate-700 p-4 rounded-2xl flex items-center gap-4">
                  <div className="w-12 h-12 bg-emerald-500/20 text-emerald-400 rounded-2xl flex items-center justify-center text-xl shadow">
                    🐟
                  </div>
                  <div className="flex-1">
                    <span className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider">Culture Pet Companion</span>
                    <h4 className="text-xs font-bold text-slate-100">{user.pet_name} (Level 2)</h4>
                    <p className="text-[10px] text-slate-300">Fed with 14 daily vocabulary lessons.</p>
                  </div>
                  <div className="w-16 bg-slate-700 h-2 rounded-full overflow-hidden">
                    <div className="bg-emerald-400 h-full w-3/4"></div>
                  </div>
                </div>

                {/* Community Crowdsourced Vocabulary Feed (ERD entities: vocabulary_word_entries, word_audio_clips) */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">Recent Community Submissions</h3>
                    <span className="text-[10px] text-amber-400 font-semibold">Realtime Sync Active ⚡</span>
                  </div>

                  <div className="space-y-2.5">
                    
                    {/* Word Entry Card 1 */}
                    <div className="bg-slate-800/90 border border-slate-700/80 p-3.5 rounded-2xl shadow-md">
                      <div className="flex justify-between items-start">
                        <div>
                          <span className="text-base font-black text-amber-400">Mapaldit</span>
                          <span className="text-[10px] bg-slate-700 text-slate-300 px-2 py-0.5 rounded-md ml-2 font-mono">adjective</span>
                        </div>
                        <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full font-semibold">Verified (+14)</span>
                      </div>
                      <p className="text-xs text-slate-200 mt-1"><strong>Tagalog:</strong> Mainit / Matindi (Hot / Intense)</p>
                      <p className="text-[11px] italic text-slate-400 mt-1">"Mapaldit ya ing aldo ngeni." (The sun is very hot today.)</p>
                      <div className="mt-3 pt-2.5 border-t border-slate-700 flex items-center justify-between text-[11px] text-slate-400">
                        <span className="flex items-center gap-1"><Mic size={12} className="text-amber-400" /> Native Audio by Apung Maria</span>
                        <button className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 px-3 py-1 rounded-lg text-[10px] font-bold transition flex items-center gap-1">
                          ▶ Play Audio
                        </button>
                      </div>
                    </div>

                    {/* Word Entry Card 2 */}
                    <div className="bg-slate-800/90 border border-slate-700/80 p-3.5 rounded-2xl shadow-md">
                      <div className="flex justify-between items-start">
                        <div>
                          <span className="text-base font-black text-amber-400">Buri</span>
                          <span className="text-[10px] bg-slate-700 text-slate-300 px-2 py-0.5 rounded-md ml-2 font-mono">verb</span>
                        </div>
                        <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full font-semibold">Verified (+29)</span>
                      </div>
                      <p className="text-xs text-slate-200 mt-1"><strong>Tagalog:</strong> Gusto / Nais (Want / Desire)</p>
                      <p className="text-[11px] italic text-slate-400 mt-1">"Buri kong mangan sisig." (I want to eat sisig.)</p>
                      <div className="mt-3 pt-2.5 border-t border-slate-700 flex items-center justify-between text-[11px] text-slate-400">
                        <span className="flex items-center gap-1"><Mic size={12} className="text-amber-400" /> Native Audio by Kuya Nestor</span>
                        <button className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 px-3 py-1 rounded-lg text-[10px] font-bold transition flex items-center gap-1">
                          ▶ Play Audio
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Offline Sync Status Widget */}
                <div className="bg-slate-800/50 border border-dashed border-slate-700 p-3 rounded-2xl text-center">
                  <p className="text-[10px] text-slate-400 flex items-center justify-center gap-1">
                    <RefreshCw size={12} className="text-emerald-400 animate-spin" /> IndexedDB Offline Persistence Synced (0 pending items)
                  </p>
                </div>

              </div>}

              {dashboardTab === 'leaderboards' && (
                <section className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-6" aria-labelledby="leaderboard-title">
                  <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-amber-400">Community rankings</p>
                      <h2 id="leaderboard-title" className="text-2xl font-black text-white">Leaderboards</h2>
                      <p className="mt-1 text-xs text-slate-400">Celebrate the learners keeping Kapampangan alive.</p>
                    </div>
                    <div className="flex rounded-lg border border-slate-700 bg-slate-800 p-1" aria-label="Leaderboard period">
                      {[['weekly', 'This week'], ['allTime', 'All time']].map(([period, label]) => (
                        <button
                          key={period}
                          type="button"
                          onClick={() => setLeaderboardPeriod(period)}
                          aria-pressed={leaderboardPeriod === period}
                          className={`rounded-md px-3 py-2 text-xs font-bold transition ${leaderboardPeriod === period ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:text-white'}`}
                        >{label}</button>
                      ))}
                    </div>
                  </div>
                  <div className="overflow-hidden rounded-xl border border-slate-700 bg-slate-800/80">
                    <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_5rem] items-center gap-3 border-b border-slate-700 px-4 py-3 text-[10px] font-bold uppercase tracking-wider text-slate-400 sm:grid-cols-[3rem_minmax(0,1fr)_6rem_6rem]">
                      <span>Rank</span><span>Learner</span><span className="text-right">Points</span><span className="hidden text-right sm:block">Streak</span>
                    </div>
                    {leaderboardEntries.map((entry, index) => (
                      <div key={entry.isCurrentUser ? 'current-user' : entry.name} className={`grid grid-cols-[2.5rem_minmax(0,1fr)_5rem] items-center gap-3 border-b border-slate-700/70 px-4 py-3.5 last:border-b-0 sm:grid-cols-[3rem_minmax(0,1fr)_6rem_6rem] ${entry.isCurrentUser ? 'bg-amber-400/10' : ''}`}>
                        <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-black ${index === 0 ? 'bg-amber-400 text-slate-950' : index === 1 ? 'bg-slate-300 text-slate-950' : index === 2 ? 'bg-orange-700 text-white' : 'bg-slate-700 text-slate-300'}`}>{index + 1}</span>
                        <div className="min-w-0">
                          <p className={`truncate text-sm font-bold ${entry.isCurrentUser ? 'text-amber-300' : 'text-slate-100'}`}>{entry.name}{entry.isCurrentUser && <span className="ml-2 text-[9px] font-bold uppercase tracking-wider text-amber-400">You</span>}</p>
                          <p className="mt-0.5 truncate text-[11px] text-slate-400">{entry.barangay}</p>
                        </div>
                        <span className="text-right text-sm font-extrabold text-white">{entry[leaderboardPeriod].toLocaleString()}<span className="ml-1 text-[10px] font-medium text-slate-400">pts</span></span>
                        <span className="hidden items-center justify-end gap-1 text-xs font-semibold text-slate-300 sm:flex"><Flame size={13} className="text-amber-400" />{entry.streak} days</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-4 text-xs text-slate-300">
                    <Trophy size={18} className="shrink-0 text-amber-400" />
                    <p>Your practice earns points. Keep learning daily to climb the rankings.</p>
                  </div>
                </section>
              )}

              {dashboardTab === 'profile' && (
                <section className="mx-auto w-full max-w-4xl space-y-5 p-4 sm:p-6" aria-labelledby="profile-title">
                  <div>
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-amber-400">Your learning journey</p>
                    <h2 id="profile-title" className="text-2xl font-black text-white">Profile</h2>
                  </div>
                  <div className="overflow-hidden rounded-xl border border-slate-700 bg-slate-800/80">
                    <div className="h-20 bg-gradient-to-r from-[#0b1f32] via-[#15415a] to-[#0b1f32]" />
                    <div className="px-5 pb-5">
                      <div className="-mt-9 flex flex-wrap items-end justify-between gap-3">
                        <div className="flex items-end gap-3">
                          <div className="flex h-[4.5rem] w-[4.5rem] items-center justify-center rounded-xl border-4 border-slate-800 bg-amber-400 text-xl font-black uppercase text-slate-950">{`${user.first_name?.[0] || ''}${user.last_name?.[0] || ''}`}</div>
                          <div className="pb-1">
                            <h3 className="text-lg font-extrabold text-white">{user.first_name} {user.middle_name ? `${user.middle_name} ` : ''}{user.last_name}{user.name_extension ? ` ${user.name_extension}` : ''}</h3>
                            <p className="text-xs text-slate-400">{user.role || 'Contributor'}</p>
                          </div>
                        </div>
                        <span className="mb-1 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[10px] font-bold text-emerald-300"><MapPin size={12} />{user.municipality}</span>
                      </div>
                      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
                        {[
                          { label: 'Total points', value: (user.total_points || 0).toLocaleString(), icon: Trophy, color: 'text-amber-400' },
                          { label: 'Day streak', value: user.current_streak || 0, icon: Flame, color: 'text-orange-400' },
                          { label: 'Community', value: user.barangay || user.municipality || 'Contributor', icon: Users, color: 'text-cyan-300' },
                        ].map(({ label, value, icon: Icon, color }) => (
                          <div key={label} className="rounded-lg border border-slate-700 bg-slate-900/70 p-3.5">
                            <Icon size={16} className={color} />
                            <p className="mt-3 truncate text-sm font-extrabold text-white">{value}</p>
                            <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="grid gap-5 md:grid-cols-[1.2fr_0.8fr]">
                    <div className="rounded-xl border border-slate-700 bg-slate-800/80 p-5">
                      <h3 className="text-sm font-extrabold text-white">Account details</h3>
                      <dl className="mt-4 divide-y divide-slate-700">
                        {[
                          ['Email', user.email],
                          ['Barangay', user.barangay],
                          ['Municipality', user.municipality],
                          ['Birthdate', user.birthdate ? new Date(`${user.birthdate}T00:00:00`).toLocaleDateString() : 'Not provided'],
                        ].map(([label, value]) => (
                          <div key={label} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                            <dt className="text-xs text-slate-400">{label}</dt>
                            <dd className="break-all text-right text-xs font-semibold text-slate-200">{value || 'Not provided'}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                    <div className="rounded-xl border border-slate-700 bg-slate-800/80 p-5">
                      <h3 className="text-sm font-extrabold text-white">Milestones</h3>
                      <div className="mt-4 space-y-3">
                        {[
                          { label: 'First steps', detail: 'Joined the Kapampangan learning community', earned: true },
                          { label: 'A steady rhythm', detail: 'Reach a 7-day practice streak', earned: (user.current_streak || 0) >= 7 },
                          { label: 'Word keeper', detail: 'Earn 500 learning points', earned: (user.total_points || 0) >= 500 },
                        ].map(({ label, detail, earned }) => (
                          <div key={label} className={`flex items-center gap-3 rounded-lg border p-3 ${earned ? 'border-amber-500/20 bg-amber-500/5' : 'border-slate-700 bg-slate-900/50 opacity-65'}`}>
                            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${earned ? 'bg-amber-400/15 text-amber-300' : 'bg-slate-700 text-slate-400'}`}><Award size={16} /></span>
                            <div className="min-w-0"><p className="text-xs font-bold text-slate-100">{label}</p><p className="mt-0.5 text-[10px] text-slate-400">{detail}</p></div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>
              )}

            </div>
          )}

      </main>
    </div>
  );
}