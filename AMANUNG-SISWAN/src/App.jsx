import React, { useState, useEffect, useId, useRef } from 'react';
import { onAuthStateChanged, signInWithCustomToken, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, firebaseConfigured } from './firebase';
import { 
  BookOpen, Mic, Trophy, Users, ShieldAlert, Award, Heart, Flame, 
  MapPin, Calendar, Mail, Lock, User, Eye, EyeOff, ArrowRight, 
  ArrowLeft, CheckCircle, Sparkles, LogOut, Smartphone, Globe, RefreshCw,
  ChevronDown, Moon, Sun, Search
} from 'lucide-react';

const registrationOtpApiUrl = (import.meta.env.VITE_OTP_API_URL || '').replace(/\/+$/, '');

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

function SearchableLocationSelect({ id, label, value, options, placeholder, loading, disabled, required = false, onSelect }) {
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
    </div>
  );
}

function normalizeIDText(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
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

  const nextLine = lines.slice(index + 1).find((line) => line && !/^(surname|last name|family name|given names?|first name|middle names?|name extension|suffix|date of birth|birth date|birthdate|dob|barangay|brgy\.?|city|municipality)\b/i.test(line));
  return nextLine || '';
}

function normalizeIDDate(value) {
  const match = value.match(/\b(\d{1,4})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/);
  if (!match) return '';

  const first = Number(match[1]);
  const second = Number(match[2]);
  let year = Number(match[3]);
  let month = first;
  let day = second;
  if (match[1].length === 4) {
    year = first;
    month = second;
    day = Number(match[3]);
  } else if (match[3].length === 2) {
    year += year < 30 ? 2000 : 1900;
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseIDText(text, municipalityOptions) {
  const lines = text.split(/\r?\n/).map((line) => line.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const surname = readIDField(lines, /^(?:surname|last name|family name)\s*[:#-]?\s*(.*)$/i);
  const givenNames = readIDField(lines, /^(?:given names?|first name|forename)\s*[:#-]?\s*(.*)$/i);
  const middleName = readIDField(lines, /^middle names?\s*[:#-]?\s*(.*)$/i);
  const suffix = readIDField(lines, /^(?:name extension|suffix)\s*[:#-]?\s*(.*)$/i);
  const fullName = readIDField(lines, /^(?:full name|cardholder name|name)\s*[:#-]?\s*(.*)$/i);
  const birthdateText = readIDField(lines, /^(?:date of birth|birth date|birthdate|dob)\s*[:#-]?\s*(.*)$/i);
  const barangayText = readIDField(lines, /^(?:barangay|brgy\.?)\s*[:#-]?\s*(.*)$/i).split(',')[0].trim();

  let parsedFirstName = '';
  let parsedMiddleName = middleName;
  let parsedLastName = surname;
  let parsedSuffix = suffix;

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
  const normalizedText = ` ${normalizeIDText(text)} `;
  const city = municipalityOptions
    .flatMap((location) => {
      const aliases = [location.name, location.name.replace(/^City of /i, '')];
      return aliases.map((alias) => ({ location, alias: normalizeIDText(alias) }));
    })
    .filter(({ alias }) => alias && normalizedText.includes(` ${alias} `))
    .sort((first, second) => second.alias.length - first.alias.length)[0]?.location || null;

  return {
    firstName: parsedFirstName,
    middleName: parsedMiddleName,
    lastName: parsedLastName,
    nameExtension: parsedSuffix,
    birthdate: normalizeIDDate(rawBirthdate),
    municipality: city,
    barangay: barangayText,
  };
}

export default function App() {
  // Navigation & Auth State
  const [currentView, setCurrentView] = useState('auth'); // 'landing', 'auth', 'dashboard'
  const [dashboardTab, setDashboardTab] = useState('home');
  const [leaderboardPeriod, setLeaderboardPeriod] = useState('weekly');
  const [authTab, setAuthTab] = useState('login'); // 'login', 'register'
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
  const [selectedGuestFeature, setSelectedGuestFeature] = useState('dictionary');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [registrationOtp, setRegistrationOtp] = useState('');
  const [otpSentTo, setOtpSentTo] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  // Validation & Feedback
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const hasOtpForCurrentEmail = Boolean(
    regEmail.trim() && otpSentTo === regEmail.trim().toLowerCase()
  );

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
    const scannedName = normalizeIDText(pendingScannedBarangay);
    const matchingBarangay = barangayOptions.find((location) => normalizeIDText(location.name) === scannedName);
    if (matchingBarangay) setBarangay(matchingBarangay.name);
    setPendingScannedBarangay('');
  }, [pendingScannedBarangay, barangayOptionsCityCode, selectedCityCode, barangayOptions]);

  const getIDOCRWorker = async () => {
    if (idOCRWorkerRef.current) return idOCRWorkerRef.current;
    if (!idOCRWorkerPromiseRef.current) {
      idOCRWorkerPromiseRef.current = import('tesseract.js')
        .then(({ createWorker }) => createWorker('eng', 1, {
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

    setIdScanStatus('scanning');
    idScanActiveRef.current = true;
    setIdScanProgress(0);
    setIdScanMessage(idScannerReady ? 'Preparing your image...' : 'Starting the scanner for its first use...');

    try {
      const worker = await getIDOCRWorker();
      setIdScannerReady(true);
      let imageForOCR = file;
      try {
        const bitmap = await createImageBitmap(file);
        const maxDimension = 2000;
        const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
        if (scale < 1) {
          setIdScanMessage('Optimizing photo for a faster scan...');
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(bitmap.width * scale);
          canvas.height = Math.round(bitmap.height * scale);
          const context = canvas.getContext('2d');
          if (context) {
            context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            imageForOCR = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9)) || file;
          }
        }
        bitmap.close();
      } catch {
        imageForOCR = file;
      }
      setIdScanMessage('Reading text from your ID...');
      const { data: { text } } = await worker.recognize(imageForOCR);
      const scanned = parseIDText(text, municipalityOptions);
      const fieldCount = [scanned.firstName, scanned.middleName, scanned.lastName, scanned.nameExtension, scanned.birthdate, scanned.municipality, scanned.barangay].filter(Boolean).length;

      setIdScanProgress(100);
      setIdScanStatus('complete');
      setIdScanMessage('');
      setScannedIDReview({ ...scanned, imageUrl: URL.createObjectURL(file), fieldCount });
    } catch (error) {
      setIdScanStatus('error');
      setIdScanMessage('The ID could not be read. Try a clearer, well-lit image or enter your details manually.');
    } finally {
      idScanActiveRef.current = false;
      event.target.value = '';
    }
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
    if (scannedIDReview.barangay) setPendingScannedBarangay(scannedIDReview.barangay);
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
    try {
      await callRegistrationOtpApi('send-otp', { email });
      setOtpSentTo(email);
      setRegistrationOtp('');
      setSuccessMsg(`A six-digit verification code was sent to ${email}.`);
    } catch (error) {
      setErrorMsg(getFirebaseErrorMessage(error));
    } finally {
      setOtpSending(false);
    }
  };

  // Handle Register Final Submission
  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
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
    if (otpSentTo !== email) {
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
      setOtpSentTo('');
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
    setOtpSentTo('');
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
            <img src="/amanung-siswan-logo.svg" alt="" className="h-12 w-12 object-contain" />
            <span className="brand-name hidden text-lg font-extrabold text-[#0b1f32] sm:inline">Amanung Siswan</span>
          </button>
          <nav className="flex items-center gap-1 sm:gap-4" aria-label="Main navigation">
            <button onClick={() => setCurrentView('features')} className={`rounded-md px-2 py-2 text-xs font-semibold transition sm:px-3 sm:text-sm ${currentView === 'features' ? 'text-[#0b1f32]' : 'text-slate-600 hover:text-[#0b1f32]'}`}>
              <span className="sm:hidden">Features</span><span className="hidden sm:inline">Explore features</span>
            </button>
            <button onClick={() => { setCurrentView('auth'); setAuthTab('login'); }} className="rounded-md px-2 py-2 text-xs font-semibold text-slate-700 hover:text-[#0b1f32] sm:px-3 sm:text-sm">
              Sign in
            </button>
            <button onClick={() => { setCurrentView('auth'); setAuthTab('register'); setRegisterStep(1); }} className="create-account rounded-md bg-[#0b1f32] px-2.5 py-2.5 text-xs font-bold text-white transition hover:bg-[#12273d] sm:px-4 sm:text-sm">
              <span className="sm:hidden">Join</span><span className="hidden sm:inline">Create account</span>
            </button>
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
              <div className="max-w-3xl">
                <p className="mb-3 text-sm font-bold uppercase tracking-[0.16em] text-[#ff5722]">Open to everyone</p>
                <h1 className="text-4xl font-black leading-tight text-[#0b1f32] sm:text-5xl">Discover the language. Keep it living.</h1>
                <p className="mt-5 max-w-2xl text-lg leading-8 text-slate-600">Explore Amanung Siswan before creating an account. Choose a feature to see what the community is building.</p>
              </div>
              <div className="mt-10 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
                <div key={feature.id} className="feature-preview mt-6 grid overflow-hidden rounded-lg bg-[#0b1f32] text-white md:grid-cols-[minmax(260px,0.9fr)_1.1fr] xl:grid-cols-[minmax(280px,0.9fr)_1.1fr_auto]">
                  <img src={feature.image} alt={feature.imageAlt} className="feature-preview-image" />
                  <div className="feature-preview-copy flex flex-col justify-center px-6 py-7 sm:px-8 lg:px-10">
                    <p className="text-sm font-bold uppercase tracking-widest text-[#ffcc00]">Feature preview</p>
                    <h2 className="mt-2 text-2xl font-bold">{feature.title}</h2>
                    <p className="mt-3 max-w-2xl leading-7 text-slate-200">{feature.sample}</p>
                  </div>
                  <div className="flex items-center px-6 pb-7 md:col-span-2 md:justify-end md:px-8 xl:col-span-1 xl:py-8">
                    <button onClick={() => { setCurrentView('auth'); setAuthTab('register'); setRegisterStep(1); }} className="w-full rounded-md bg-[#ffcc00] px-6 py-3 font-bold text-[#0b1f32] transition hover:bg-[#ffd84d] sm:w-auto">Join the community</button>
                  </div>
                </div>
              ))}
            </section>
          )}

          {/* ================= VIEW 2: AUTHENTICATION (LOGIN & REGISTER - FIGMA EXACT MATCH) ================= */}
          {currentView === 'auth' && (
            <div className="auth-view mx-auto grid min-h-[calc(100vh-77px)] w-full max-w-7xl grid-cols-1 bg-[#0b1f32] text-slate-900 lg:grid-cols-2">
              
              <section className="flex flex-col justify-between px-8 py-10 text-white sm:px-12 lg:px-16 lg:py-14">
                <div>
                <img
                  src="/amanung-siswan-logo.svg"
                  alt="Amanung Siswan Kapampangan, learn the language"
                  className="mb-8 h-44 w-44 object-contain"
                />
                <p className="text-sm font-bold uppercase tracking-[0.2em] text-[#ffcc00]">Kapampangan language & culture</p>
                <h1 className="mt-4 max-w-xl text-4xl font-black leading-tight sm:text-5xl">Keep our words alive, together.</h1>
                <p className="mt-5 max-w-xl text-base leading-7 text-slate-300">A shared place to learn Kapampangan, record native pronunciations, and grow a living community dictionary.</p>
                </div>
                <div className="mt-12 grid gap-4 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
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
                <div className="w-full max-w-xl">
                  <div className="mb-8">
                    <p className="auth-panel-eyebrow text-sm font-bold uppercase tracking-[0.16em]">Welcome to Amanung Siswan</p>
                    <h2 className="mt-2 text-3xl font-extrabold text-[#0b1f32]">{authTab === 'login' ? 'Sign in to continue' : 'Create your account'}</h2>
                    <p className="mt-2 text-sm text-slate-600">{authTab === 'login' ? 'Pick up where your learning left off.' : 'Join speakers preserving Kapampangan.'}</p>
                  </div>

                  <div className="mb-7 flex max-w-sm rounded-md bg-slate-100 p-1">
                  <button 
                    onClick={() => { setAuthTab('login'); setRegisterStep(1); setErrorMsg(''); setSuccessMsg(''); }}
                    className={`flex-1 rounded py-3 text-sm font-bold transition ${authTab === 'login' ? 'bg-[#0b1f32] text-white shadow-sm' : 'text-[#0b1f32] hover:bg-white'}`}
                  >
                    LOGIN
                  </button>
                  <button 
                    onClick={() => { setAuthTab('register'); setRegisterStep(1); setErrorMsg(''); setSuccessMsg(''); }}
                    className={`flex-1 rounded py-3 text-sm font-bold transition ${authTab === 'register' ? 'bg-[#0b1f32] text-white shadow-sm' : 'text-[#0b1f32] hover:bg-white'}`}
                  >
                    REGISTER
                  </button>
                </div>

              {/* Form Content Container */}
              <div className="w-full">
                
                {/* LOGIN FORM */}
                {authTab === 'login' && (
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
                )}

                {/* MULTI-STEP REGISTER FORM */}
                {authTab === 'register' && (
                  <div>
                    {/* Step Indicator */}
                    <div className="flex items-center justify-between mb-4 px-2">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Step {registerStep} of 2</span>
                      <div className="flex gap-1.5">
                        <div className={`w-6 h-1.5 rounded-full ${registerStep === 1 ? 'bg-[#ffcc00]' : 'bg-slate-300'}`}></div>
                        <div className={`w-6 h-1.5 rounded-full ${registerStep === 2 ? 'bg-[#ffcc00]' : 'bg-slate-300'}`}></div>
                      </div>
                    </div>

                    {registerStep === 1 && !scannedIDReview && (
                      <div className="id-scan-panel mb-4 rounded-md border border-sky-100 bg-sky-50 p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-bold text-[#0b1f32]">Fill details from your ID</p>
                            <p className="mt-1 text-xs leading-5 text-slate-600">Image processing stays in this browser. Review every filled field.</p>
                            <p className="mt-1 text-[11px] font-semibold text-[#0b1f32]">{idScannerReady ? 'Scanner ready' : 'Preparing scanner in background...'}</p>
                          </div>
                          <button
                            type="button"
                            disabled={idScanStatus === 'scanning'}
                            onClick={() => idFileInputRef.current?.click()}
                            className="flex items-center gap-2 rounded-md bg-[#0b1f32] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#12273d] disabled:cursor-wait disabled:opacity-70"
                          >
                            {idScanStatus === 'scanning' ? <RefreshCw size={15} className="animate-spin" /> : <Smartphone size={15} />}
                            {idScanStatus === 'scanning' ? 'Scanning ID...' : 'Scan ID'}
                          </button>
                          <input
                            ref={idFileInputRef}
                            type="file"
                            accept="image/*"
                            capture="environment"
                            onChange={handleIDScan}
                            className="sr-only"
                            aria-label="Choose or take a photo of your ID"
                          />
                        </div>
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
                            <p className="mt-1 text-xs leading-5 text-slate-600">Compare these suggestions with your ID. Nothing is added to the form until you confirm.</p>
                          </div>
                          <span className="rounded-full bg-[#fff4c1] px-2.5 py-1 text-[11px] font-bold text-[#0b1f32]">{scannedIDReview.fieldCount} detected</span>
                        </div>

                        <div className="grid gap-4 sm:grid-cols-[minmax(160px,0.8fr)_1.2fr]">
                          <figure className="id-review-image overflow-hidden rounded-md border">
                            <img src={scannedIDReview.imageUrl} alt="Preview of the ID image you scanned" className="max-h-48 w-full object-contain" />
                            <figcaption className="border-t px-3 py-2 text-[11px] text-slate-500">Your image stays on this device.</figcaption>
                          </figure>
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

                        <div className="mt-5 flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setScannedIDReview(null);
                              setIdScanMessage('');
                              window.setTimeout(() => idFileInputRef.current?.click(), 0);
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
                      <form onSubmit={handleNextRegisterStep} noValidate className="space-y-3">
                        <div className="space-y-1">
                          <label htmlFor={regFirstNameId} className="text-xs font-bold text-slate-700 block">First Name *</label>
                          <input 
                            id={regFirstNameId}
                            type="text" 
                            required
                            placeholder="e.g. Juan"
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                            className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-2.5 px-4 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <label htmlFor={regMiddleNameId} className="text-xs font-bold text-slate-700 block">Middle Name</label>
                            <input 
                              id={regMiddleNameId}
                              type="text" 
                              placeholder="Optional"
                              value={middleName}
                              onChange={(e) => setMiddleName(e.target.value)}
                              className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-2.5 px-3 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                          <div className="space-y-1">
                            <label htmlFor={regLastNameId} className="text-xs font-bold text-slate-700 block">Last Name *</label>
                            <input 
                              id={regLastNameId}
                              type="text" 
                              required
                              placeholder="e.g. Dizon"
                              value={lastName}
                              onChange={(e) => setLastName(e.target.value)}
                              className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-2.5 px-3 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <SearchableLocationSelect
                              id={regExtensionId}
                              label="Name Extension"
                              value={nameExtension}
                              options={[
                                { code: 'Jr.', name: 'Jr.' },
                                { code: 'Sr.', name: 'Sr.' },
                                { code: 'II', name: 'II' },
                                { code: 'III', name: 'III' },
                                { code: 'IV', name: 'IV' },
                                { code: 'V', name: 'V' },
                              ]}
                              placeholder="Select suffix (optional)"
                              loading={false}
                              disabled={false}
                              onSelect={(option) => setNameExtension(option.name)}
                            />
                          </div>
                          <div className="space-y-1">
                            <SearchableLocationSelect
                              id={regMunicipalityId}
                              label="City / Municipality *"
                              value={municipality}
                              options={municipalityOptions}
                              placeholder="Select city or municipality"
                              loading={!municipalityOptions.length}
                              disabled={!municipalityOptions.length}
                              required
                              onSelect={(location) => {
                                setSelectedCityCode(location.code);
                                setMunicipality(location.name);
                              }}
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <SearchableLocationSelect
                            id="reg-barangay"
                            label="Barangay *"
                            value={barangay}
                            options={barangayOptions}
                            placeholder="Select barangay"
                            loading={locationLoading}
                            disabled={!selectedCityCode || locationLoading || !barangayOptions.length}
                            required
                            onSelect={(location) => setBarangay(location.name)}
                          />
                          {locationError && <p className="text-xs text-rose-700">{locationError}</p>}
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={regBirthdateId} className="text-xs font-bold text-slate-700 block flex items-center justify-between">
                            <span>Birthday *</span>
                            <span className="text-[10px] text-amber-600 font-normal">Must be at least 13 years old</span>
                          </label>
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
                              className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-2.5 pl-10 pr-3 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                        </div>

                        <div className="pt-3">
                          <button 
                            type="submit"
                            className="w-full bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold py-3.5 rounded-2xl shadow-md transition transform active:scale-98 text-sm uppercase tracking-wider flex items-center justify-center gap-2"
                          >
                            Next Step <ArrowRight size={16} />
                          </button>
                        </div>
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
                              type="email" 
                              required
                              autoComplete="email"
                              placeholder="name@example.com"
                              value={regEmail}
                              onChange={(e) => setRegEmail(e.target.value)}
                              className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-3 pl-10 pr-4 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={handleSendRegistrationOtp}
                            disabled={otpSending || authLoading}
                            className="otp-send-button mt-2 inline-flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {otpSending && <RefreshCw size={13} className="animate-spin" />}
                            {otpSending ? 'Sending code...' : hasOtpForCurrentEmail ? 'Resend Verification Code' : 'Send Verification Code'}
                          </button>
                          {(!firebaseConfigured || !registrationOtpApiUrl) && <p className="mt-1 text-[11px] text-rose-700">Configure Firebase and the registration Worker to enable email verification.</p>}
                        </div>

                        {hasOtpForCurrentEmail && (
                          <div className="space-y-1">
                            <label htmlFor="registration-otp" className="text-xs font-bold text-slate-700 block">Email verification code *</label>
                            <input
                              id="registration-otp"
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
                            <p className="text-[11px] text-slate-500">The code expires in 10 minutes.</p>
                          </div>
                        )}

                        <div className="space-y-1">
                          <label htmlFor={regPasswordId} className="text-xs font-bold text-slate-700 block">Password *</label>
                          <div className="relative">
                            <Lock className="absolute left-3.5 top-3.5 text-slate-400" size={16} />
                            <input 
                              id={regPasswordId}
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
                        </div>

                        <div className="space-y-1">
                          <label htmlFor={regConfirmPasswordId} className="text-xs font-bold text-slate-700 block">Confirm Password *</label>
                          <div className="relative">
                            <Lock className="absolute left-3.5 top-3.5 text-slate-400" size={16} />
                            <input 
                              id={regConfirmPasswordId}
                              type="password" 
                              required
                              autoComplete="new-password"
                              placeholder="Re-enter password"
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              className="w-full bg-slate-200/80 border border-slate-300 rounded-xl py-3 pl-10 pr-4 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                          </div>
                        </div>

                        <div className="flex gap-2 pt-4">
                          <button 
                            type="button"
                            onClick={() => setRegisterStep(1)}
                            className="w-1/3 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold py-3 rounded-2xl transition text-xs flex items-center justify-center gap-1"
                          >
                            <ArrowLeft size={14} /> Back
                          </button>
                          <button 
                            type="submit"
                            disabled={authLoading || otpSending}
                            className="w-2/3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold py-3 rounded-2xl shadow-md transition transform active:scale-98 text-xs uppercase tracking-wider disabled:cursor-wait disabled:opacity-70"
                          >
                            {authLoading ? 'Creating account...' : 'Verify & Register'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                </div>
                </div>
              </section>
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