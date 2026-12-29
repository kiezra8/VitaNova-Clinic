import React, { useEffect, useRef, useState } from 'react';
import { Watch, Bluetooth, BluetoothOff, Heart, Battery, Plus, CheckCircle2 } from 'lucide-react';
import { VitalRecord } from '../../types';
import { useLang } from '../../lib/i18n';
import { isNativeApp } from '../../lib/native';

interface HealthWatchViewProps {
  patientId: string;
  vitals: VitalRecord[];
  onAddVital: (vital: Omit<VitalRecord, 'id' | 'syncStatus'>) => Promise<void>;
}

// Standard Bluetooth health services (supported by most fitness watches and chest straps
// when "heart rate broadcast / sharing" is switched on)
const HEART_RATE_SERVICE = 'heart_rate';
const HEART_RATE_MEASUREMENT = 'heart_rate_measurement';
const BATTERY_SERVICE = 'battery_service';
const BATTERY_LEVEL = 'battery_level';

const parseHeartRate = (value: DataView) => {
  const flags = value.getUint8(0);
  return flags & 0x1 ? value.getUint16(1, true) : value.getUint8(1);
};

// The same services by number, for the Android app (it talks to Bluetooth through the phone, not Chrome)
const uuid = (n: number) => `0000${n.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`;
const HR_UUID = uuid(0x180d);
const HR_MEASUREMENT_UUID = uuid(0x2a37);
const BATTERY_UUID = uuid(0x180f);
const BATTERY_LEVEL_UUID = uuid(0x2a19);

const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export const HealthWatchView: React.FC<HealthWatchViewProps> = ({ patientId, vitals, onAddVital }) => {
  const { t } = useLang();
  const bluetoothSupported = isNativeApp || (typeof navigator !== 'undefined' && !!(navigator as any).bluetooth);

  const [deviceName, setDeviceName] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [liveHr, setLiveHr] = useState<number | null>(null);
  const [battery, setBattery] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const deviceRef = useRef<any>(null);

  // Manual reading form
  const [hr, setHr] = useState('');
  const [sys, setSys] = useState('');
  const [dia, setDia] = useState('');
  const [spo2, setSpo2] = useState('');
  const [temp, setTemp] = useState('');

  const dropDevice = () => {
    const d = deviceRef.current;
    deviceRef.current = null;
    if (!d) return;
    if (d.nativeId) {
      import('@capacitor-community/bluetooth-le').then(({ BleClient }) => BleClient.disconnect(d.nativeId)).catch(() => {});
    } else {
      try {
        d.gatt?.disconnect();
      } catch {
        /* ignore */
      }
    }
  };

  useEffect(() => () => dropDevice(), []);

  const flash = (msg: string) => {
    setSaved(msg);
    setTimeout(() => setSaved(null), 3000);
  };

  // Android app: the phone's own Bluetooth
  const connectNative = async () => {
    const { BleClient } = await import('@capacitor-community/bluetooth-le');
    try {
      await BleClient.initialize({ androidNeverForLocation: true });
    } catch {
      setError(t('cw.btOff')); // permission refused or no Bluetooth on this phone
      return;
    }
    try {
      if (!(await BleClient.isEnabled())) {
        try {
          await BleClient.requestEnable();
        } catch {
          /* the person said no */
        }
        if (!(await BleClient.isEnabled())) {
          setError(t('cw.btOff'));
          return;
        }
      }
    } catch {
      /* can't tell: try anyway */
    }

    setConnecting(true);
    let device: { deviceId: string; name?: string };
    try {
      // List every nearby Bluetooth device: many watches only reveal heart rate after connecting
      device = await BleClient.requestDevice({ optionalServices: [HR_UUID, BATTERY_UUID] });
    } catch (e: any) {
      setConnecting(false);
      if (!/cancel/i.test(String(e?.message || e))) setError(t('cw.connectError'));
      return;
    }

    const name = device.name || 'Watch';
    const id = device.deviceId;
    try {
      await BleClient.connect(id, () => {
        deviceRef.current = null;
        setDeviceName(null);
        setLiveHr(null);
        setBattery(null);
      });
      deviceRef.current = { nativeId: id };

      const services = await BleClient.getServices(id);
      const has = (u: string) => services.some((sv) => sv.uuid.toLowerCase() === u);
      if (!has(HR_UUID)) {
        dropDevice();
        setError(t('cw.noHrService', { name }));
        return;
      }

      await BleClient.startNotifications(id, HR_UUID, HR_MEASUREMENT_UUID, (value) => {
        try {
          setLiveHr(parseHeartRate(value));
        } catch {
          /* skip a bad reading */
        }
      });
      setDeviceName(name);

      if (has(BATTERY_UUID)) {
        try {
          setBattery((await BleClient.read(id, BATTERY_UUID, BATTERY_LEVEL_UUID)).getUint8(0));
        } catch {
          setBattery(null);
        }
      } else setBattery(null);
    } catch {
      dropDevice();
      setError(t('cw.connectError'));
    } finally {
      setConnecting(false);
    }
  };

  const connect = async () => {
    setError(null);
    if (isNativeApp) return connectNative();
    const bt = (navigator as any).bluetooth;
    try {
      if (bt.getAvailability && !(await bt.getAvailability())) {
        setError(t('cw.btOff'));
        return;
      }
    } catch {
      /* can't tell: try anyway */
    }
    setConnecting(true);
    let device: any = null;
    try {
      // List every nearby Bluetooth device: many watches only reveal heart rate after connecting
      device = await bt.requestDevice({
        acceptAllDevices: true,
        optionalServices: [HEART_RATE_SERVICE, BATTERY_SERVICE]
      });
    } catch (e: any) {
      setConnecting(false);
      // NotFoundError = the person closed the list without choosing
      if (e?.name === 'SecurityError' || e?.name === 'NotAllowedError') setError(t('cw.btOff'));
      else if (e?.name !== 'NotFoundError') setError(t('cw.connectError'));
      return;
    }

    const name = device.name || 'Watch';
    try {
      deviceRef.current = device;
      device.addEventListener('gattserverdisconnected', () => {
        setDeviceName(null);
        setLiveHr(null);
        setBattery(null);
      });
      const server = await device.gatt.connect();

      let hrChar: any;
      try {
        const hrService = await server.getPrimaryService(HEART_RATE_SERVICE);
        hrChar = await hrService.getCharacteristic(HEART_RATE_MEASUREMENT);
      } catch {
        // Connected, but this watch does not share heart rate the standard way
        try {
          device.gatt.disconnect();
        } catch {
          /* ignore */
        }
        deviceRef.current = null;
        setError(t('cw.noHrService', { name }));
        return;
      }

      hrChar.addEventListener('characteristicvaluechanged', (e: any) => {
        try {
          setLiveHr(parseHeartRate(e.target.value));
        } catch {
          /* skip a bad reading */
        }
      });
      await hrChar.startNotifications();
      setDeviceName(name);

      try {
        const bService = await server.getPrimaryService(BATTERY_SERVICE);
        const bChar = await bService.getCharacteristic(BATTERY_LEVEL);
        setBattery((await bChar.readValue()).getUint8(0));
      } catch {
        setBattery(null); // not every watch shares its battery level
      }
    } catch {
      setError(t('cw.connectError'));
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = () => {
    dropDevice();
    setDeviceName(null);
    setLiveHr(null);
    setBattery(null);
  };

  const baseVital = () => ({
    patientId,
    timestamp: new Date().toISOString(),
    recordedBy: patientId,
    recordedByRole: 'patient' as const,
    deviceId: deviceName || 'manual'
  });

  const saveLive = async () => {
    if (!liveHr) return;
    await onAddVital({ ...baseVital(), heartRate: liveHr, notes: `From ${deviceName}` });
    flash(t('cw.hrSaved'));
  };

  const saveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = (v: string) => (v.trim() ? Number(v) : undefined);
    const reading = {
      heartRate: num(hr),
      systolicBP: num(sys),
      diastolicBP: num(dia),
      spO2: num(spo2),
      temperature: num(temp)
    };
    if (Object.values(reading).every((v) => v === undefined)) return;
    await onAddVital({ ...baseVital(), ...reading, deviceId: 'manual' });
    setHr('');
    setSys('');
    setDia('');
    setSpo2('');
    setTemp('');
    flash(t('cw.saved'));
  };

  const myReadings = vitals
    .filter((v) => v.patientId === patientId)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 10);

  const input = 'w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/40';

  return (
    <div className="max-w-2xl space-y-6 pb-24 text-slate-900">
      {saved && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[300] px-4 py-2.5 rounded-full bg-emerald-600 text-white text-sm font-semibold flex items-center gap-2 shadow-lg">
          <CheckCircle2 className="w-4 h-4" />
          {saved}
        </div>
      )}

      <h1 className="text-xl font-bold">{t('nav.watch')}</h1>

      {/* Connect */}
      <section className="rounded-2xl border border-slate-200 p-4 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <Watch className="w-6 h-6" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold">{deviceName || t('cw.noWatch')}</p>
            {deviceName && battery !== null && (
              <p className="text-xs text-slate-500 flex items-center gap-1">
                <Battery className="w-3.5 h-3.5" /> {battery}%
              </p>
            )}
          </div>
          {deviceName ? (
            <button onClick={disconnect} className="px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700">
              {t('cw.disconnect')}
            </button>
          ) : (
            <button
              onClick={connect}
              disabled={!bluetoothSupported || connecting}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-bold flex items-center gap-1.5"
            >
              <Bluetooth className="w-4 h-4" />
              {connecting ? t('cw.connecting') : t('cw.connect')}
            </button>
          )}
        </div>

        {deviceName && (
          <div className="flex items-center justify-between rounded-xl bg-rose-50 px-4 py-3">
            <div className="flex items-center gap-2">
              <Heart className={`w-6 h-6 text-rose-600 ${liveHr ? 'animate-pulse' : ''}`} />
              <span className="text-3xl font-bold">{liveHr ?? '--'}</span>
              <span className="text-sm text-slate-500">bpm</span>
            </div>
            <button
              onClick={saveLive}
              disabled={!liveHr}
              className="px-3 py-2 rounded-xl bg-white border border-rose-200 text-rose-700 text-sm font-semibold disabled:opacity-50"
            >
              {t('common.save')}
            </button>
          </div>
        )}

        {error && <p className="text-sm text-rose-600">{error}</p>}
        {connecting && <p className="text-sm text-slate-500">{t('cw.pickHint')}</p>}

        {!bluetoothSupported && (
          <p className="text-sm text-slate-600 flex items-start gap-2">
            <BluetoothOff className="w-4 h-4 mt-0.5 shrink-0" />
            {t('cw.noBluetooth')}
          </p>
        )}

        <ol className="text-sm text-slate-600 space-y-1 list-decimal pl-5">
          <li>{t('cw.step1')}</li>
          <li>{t('cw.step2')}</li>
          <li>{t('cw.step3')}</li>
        </ol>
      </section>

      {/* Manual reading */}
      <section className="rounded-2xl border border-slate-200 p-4 space-y-3">
        <h2 className="font-semibold">{t('cw.addReading')}</h2>
        <form onSubmit={saveManual} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">{t('cw.heartRate')}</span>
              <input type="number" inputMode="numeric" min={20} max={250} value={hr} onChange={(e) => setHr(e.target.value)} className={input} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">{t('cw.oxygen')}</span>
              <input type="number" inputMode="numeric" min={50} max={100} value={spo2} onChange={(e) => setSpo2(e.target.value)} className={input} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">{t('cw.bp')}</span>
              <div className="flex items-center gap-1.5">
                <input type="number" inputMode="numeric" placeholder="120" min={60} max={260} value={sys} onChange={(e) => setSys(e.target.value)} className={input} />
                <span className="text-slate-400">/</span>
                <input type="number" inputMode="numeric" placeholder="80" min={30} max={160} value={dia} onChange={(e) => setDia(e.target.value)} className={input} />
              </div>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">{t('cw.temp')}</span>
              <input type="number" inputMode="decimal" step="0.1" min={30} max={45} value={temp} onChange={(e) => setTemp(e.target.value)} className={input} />
            </label>
          </div>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold flex items-center justify-center gap-1.5">
            <Plus className="w-4 h-4" />
            {t('cw.saveReading')}
          </button>
        </form>
      </section>

      {/* History */}
      {myReadings.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">{t('cw.recent')}</h2>
          <div className="divide-y divide-slate-100 border-y border-slate-100">
            {myReadings.map((v) => (
              <div key={v.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <div className="flex flex-wrap gap-x-4 gap-y-0.5">
                  {v.heartRate !== undefined && <span className="inline-flex items-center gap-1"><Heart className="w-3 h-3" />{v.heartRate} bpm</span>}
                  {v.systolicBP !== undefined && (
                    <span>
                      BP {v.systolicBP}/{v.diastolicBP ?? '–'}
                    </span>
                  )}
                  {v.spO2 !== undefined && <span>SpO₂ {v.spO2}%</span>}
                  {v.temperature !== undefined && <span>{v.temperature}°C</span>}
                </div>
                <span className="text-xs text-slate-400 shrink-0">{fmtWhen(v.timestamp)}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
