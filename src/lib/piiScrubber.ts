export interface PiiScrubResult {
  redactedText: string;
  piiDetected: boolean;
  totalRedactions: number;
  counts: {
    aadhaar: number;
    mobile: number;
    pan: number;
    bankAccount: number;
    ifsc: number;
  };
  categories: string[];
}

// 12-digit Aadhaar (e.g. 1234 5678 9012 or 1234-5678-9012 or 123456789012)
const AADHAAR_REGEX = /(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/g;

// Indian mobile numbers (+91 / 91 / 0 optional + 10 digits starting with 6-9)
const MOBILE_REGEX = /(?:\+91[\s-]?|(?<!\d)91[\s-]?|(?<!\d)0)?(?<!\d)[6-9]\d{4}[\s-]?\d{5}(?!\d)/g;

// PAN Card (5 uppercase letters + 4 digits + 1 letter)
const PAN_REGEX = /\b[A-Za-z]{5}\d{4}[A-Za-z]\b/g;

// Indian IFSC code (e.g., SBIN0001234)
const IFSC_REGEX = /\b[A-Za-z]{4}0[A-Za-z0-9]{6}\b/g;

// Bank account numbers (9 to 18 digits, optionally separated by hyphens/spaces)
const BANK_ACCOUNT_REGEX = /(?<!\d)\d{9,18}(?!\d)/g;

export function scrubPii(input: string): PiiScrubResult {
  if (!input) {
    return {
      redactedText: '',
      piiDetected: false,
      totalRedactions: 0,
      counts: { aadhaar: 0, mobile: 0, pan: 0, bankAccount: 0, ifsc: 0 },
      categories: [],
    };
  }

  let aadhaarCount = 0;
  let mobileCount = 0;
  let panCount = 0;
  let bankAccountCount = 0;
  let ifscCount = 0;

  let text = input;

  // 1. PAN first (alphanumeric)
  text = text.replace(PAN_REGEX, () => {
    panCount += 1;
    return '[REDACTED_PAN]';
  });

  // 2. IFSC codes
  text = text.replace(IFSC_REGEX, () => {
    ifscCount += 1;
    return '[REDACTED_IFSC]';
  });

  // 3. Aadhaar (12 digits) before generic bank accounts so 12-digit Aadhaar isn't misclassified
  text = text.replace(AADHAAR_REGEX, () => {
    aadhaarCount += 1;
    return '[REDACTED_AADHAAR]';
  });

  // 4. Indian 10-digit mobile numbers
  text = text.replace(MOBILE_REGEX, () => {
    mobileCount += 1;
    return '[REDACTED_MOBILE]';
  });

  // 5. Remaining 9-18 digit sequences as bank account numbers
  text = text.replace(BANK_ACCOUNT_REGEX, () => {
    bankAccountCount += 1;
    return '[REDACTED_BANK_ACCOUNT]';
  });

  const categories: string[] = [];
  if (aadhaarCount > 0) categories.push(`Aadhaar (${aadhaarCount})`);
  if (mobileCount > 0) categories.push(`Mobile (${mobileCount})`);
  if (panCount > 0) categories.push(`PAN (${panCount})`);
  if (bankAccountCount > 0) categories.push(`Bank Account (${bankAccountCount})`);
  if (ifscCount > 0) categories.push(`IFSC (${ifscCount})`);

  const totalRedactions =
    aadhaarCount + mobileCount + panCount + bankAccountCount + ifscCount;

  return {
    redactedText: text,
    piiDetected: totalRedactions > 0,
    totalRedactions,
    counts: {
      aadhaar: aadhaarCount,
      mobile: mobileCount,
      pan: panCount,
      bankAccount: bankAccountCount,
      ifsc: ifscCount,
    },
    categories,
  };
}
