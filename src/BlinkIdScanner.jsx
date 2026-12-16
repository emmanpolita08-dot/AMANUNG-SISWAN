import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';

// Microblink BlinkID: on-device ID scanning (the kind banking apps use).
// The camera UI, auto-capture and document recognition all come from the SDK.
// The ID image never leaves the browser; only licence checks go to Microblink.

export const blinkIdLicenseKey = import.meta.env.VITE_BLINKID_LICENSE_KEY || '';

const textOf = (stringResult) => {
  if (!stringResult) return '';
  if (typeof stringResult === 'string') return stringResult.trim();
  const entry = Object.values(stringResult).find((alphabet) => alphabet?.value?.trim());
  return entry?.value.trim() || '';
};

const toISODate = (date) => {
  if (!date?.year || !date?.month || !date?.day) return '';
  return `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
};

const titleCase = (value) => value.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (match) => match.toUpperCase());

// Turn a BlinkIdScanningResult into the fields the registration form uses.
export function mapBlinkIdResult(result) {
  let firstName = textOf(result.firstName);
  let lastName = textOf(result.lastName);
  const barcode = result.subResults?.find((side) => side?.barcode?.parsed)?.barcode;
  let middleName = textOf(barcode?.middleName) || textOf(result.additionalNameInformation);
  const fullName = textOf(result.fullName);

  // Some IDs only give a full name such as "DELA CRUZ, JUAN SANTOS".
  if ((!firstName || !lastName) && fullName) {
    const [last, rest = ''] = fullName.includes(',') ? fullName.split(/,(.*)/s) : ['', fullName];
    const parts = rest.trim().split(/\s+/).filter(Boolean);
    if (!lastName) lastName = last.trim() || parts.pop() || '';
    if (!firstName) firstName = parts.length > 1 && !middleName ? parts.slice(0, -1).join(' ') : parts.join(' ');
    if (!middleName && parts.length > 1 && last) middleName = parts.at(-1);
  }

  const suffixMatch = firstName.match(/\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i);
  if (suffixMatch) firstName = firstName.slice(0, suffixMatch.index);

  return {
    firstName: firstName ? titleCase(firstName) : '',
    middleName: middleName ? titleCase(middleName) : '',
    lastName: lastName ? titleCase(lastName) : '',
    nameExtension: suffixMatch?.[1] || '',
    birthdate: toISODate(result.dateOfBirth),
    address: textOf(result.address),
    documentName: [
      result.documentClassInfo?.countryName,
      result.documentClassInfo?.documentType?.id || result.documentClassInfo?.documentType?.rawValue,
    ].filter(Boolean).join(' · '),
  };
}

export default function BlinkIdScanner({ onResult, onClose, onError }) {
  const targetRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const callbacks = useRef({ onResult, onClose, onError });
  callbacks.current = { onResult, onClose, onError };

  useEffect(() => {
    let cancelled = false;
    let component = null;
    let finished = false;

    const finish = async (callback) => {
      if (finished) return;
      finished = true;
      callback?.();
      try {
        await component?.destroy();
      } catch {
        // Already torn down.
      }
    };

    (async () => {
      try {
        const { createBlinkId } = await import('@microblink/blinkid');
        component = await createBlinkId({
          licenseKey: blinkIdLicenseKey,
          targetNode: targetRef.current,
          resourcesLocation: `${window.location.origin}${import.meta.env.BASE_URL}`,
          feedbackUiOptions: { showOnboardingGuide: false, showHelpButton: true },
          cameraManagerUiOptions: { showCloseButton: true, showTorchButton: true, zIndex: 1000 },
        });
        if (cancelled) {
          await component.destroy();
          return;
        }
        setLoading(false);

        // Only accept Philippine documents.
        component.addDocumentClassFilter((info) => info.country?.id === 'philippines' || info.country?.rawValue === 'philippines');
        component.addOnResultCallback((result) => finish(() => callbacks.current.onResult(mapBlinkIdResult(result))));
        component.addOnErrorCallback((error) => finish(() => callbacks.current.onError(error)));
        component.cameraUi.addOnDismountCallback(() => finish(() => callbacks.current.onClose()));
      } catch (error) {
        if (!cancelled) finish(() => callbacks.current.onError(error));
      }
    })();

    return () => {
      cancelled = true;
      finished = true;
      component?.destroy().catch(() => {});
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[100] bg-black" role="dialog" aria-modal="true" aria-label="Scan your ID">
      <div ref={targetRef} className="h-full w-full" />
      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-white">
          <RefreshCw className="animate-spin" size={28} />
          <p className="text-sm font-semibold">Loading the ID scanner...</p>
          <p className="max-w-xs text-xs text-white/70">The first time takes a little longer while the scanner downloads. After that it opens quickly.</p>
          <button type="button" onClick={() => callbacks.current.onClose()} className="mt-2 flex items-center gap-1 rounded-md border border-white/30 px-3 py-2 text-xs font-bold hover:bg-white/10">
            <X size={14} /> Cancel
          </button>
        </div>
      )}
    </div>
  );
}
