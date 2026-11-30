export type AttendanceStatus = 'Approved' | 'Blocked';
export type PunchAction = 'Check In' | 'Check Out';
export type LocationSource = 'Live GPS' | 'Simulated Remote';

export interface AttendanceRecord {
  id: string;
  timestamp: string;
  employeeName: string;
  siteName: string;
  action: PunchAction;
  status: AttendanceStatus;
  distanceMeters: number;
  radiusMeters: number;
  address: string;
  lat: number;
  lng: number;
  source: LocationSource;
}

export const STORAGE_KEYS = {
  logs: 'perimeter_attendance_logs_v1',
  site: 'perimeter_office_site_v1',
  employee: 'perimeter_employee_name_v1',
} as const;

export function createSeedRecords(): AttendanceRecord[] {
  const now = Date.now();
  return [
    {
      id: 'att-104',
      timestamp: new Date(now - 28 * 60 * 1000).toISOString(),
      employeeName: 'Ananya Rao',
      siteName: 'Indiranagar HQ',
      action: 'Check In',
      status: 'Approved',
      distanceMeters: 34,
      radiusMeters: 200,
      address: '100 Feet Rd, Indiranagar, Bengaluru, IN',
      lat: 12.9786,
      lng: 77.6406,
      source: 'Live GPS',
    },
    {
      id: 'att-103',
      timestamp: new Date(now - 95 * 60 * 1000).toISOString(),
      employeeName: 'Vikram Patel',
      siteName: 'Indiranagar HQ',
      action: 'Check In',
      status: 'Blocked',
      distanceMeters: 1018,
      radiusMeters: 200,
      address: 'Halasuru, Bengaluru, IN',
      lat: 12.9852,
      lng: 77.6338,
      source: 'Live GPS',
    },
    {
      id: 'att-102',
      timestamp: new Date(now - 140 * 60 * 1000).toISOString(),
      employeeName: 'Meera Nair',
      siteName: 'Indiranagar HQ',
      action: 'Check In',
      status: 'Approved',
      distanceMeters: 112,
      radiusMeters: 200,
      address: 'HAL 2nd Stage, Indiranagar, Bengaluru, IN',
      lat: 12.9776,
      lng: 77.6415,
      source: 'Live GPS',
    },
  ];
}

export function formatTimeShort(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTimeFull(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportAttendanceCsv(records: AttendanceRecord[]): void {
  const headers = [
    'Timestamp',
    'Employee',
    'Site',
    'Action',
    'Status',
    'Distance (m)',
    'Allowed Radius (m)',
    'Address',
    'Latitude',
    'Longitude',
    'Location Source',
  ];

  const rows = records.map((r) =>
    [
      r.timestamp,
      r.employeeName,
      r.siteName,
      r.action,
      r.status,
      r.distanceMeters,
      r.radiusMeters,
      r.address,
      r.lat.toFixed(6),
      r.lng.toFixed(6),
      r.source,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const csvContent = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.setAttribute('download', `perimeter-attendance-${today}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
