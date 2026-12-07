import React, { useEffect, useRef, useState } from 'react';
import { Watch, Bluetooth, BluetoothOff, Heart, Battery, Plus, CheckCircle2 } from 'lucide-react';
import { VitalRecord } from '../../types';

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

const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export const HealthWatchView: React.FC<HealthWatchViewProps> = ({ patientId, vitals, onAddVital }) => {
  const bluetoothSupported = typeof navigator !== 'undefined' && !!(navigator as any).bluetooth;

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

  useEffect(
    () => () => {
      try {
        deviceRef.current?.gatt?.disconnect();
      } catch {
        /* ignore */
      }
    },
    []
  );

  const flash = (msg: string) => {
    setSaved(msg);
    setTimeout(() => setSaved(null), 3000);
  };

  const connect = async () => {
    setError(null);
    setConnecting(true);
    try {
      const device = await (navigator as any).bluetooth.requestDevice({
        filters: [{ services: [HEART_RATE_SERVICE] }],
        optionalServices: [BATTERY_SERVICE]
      });
      deviceRef.current = device;
      device.addEventListener('gattserverdisconnected', () => {
        setDeviceName(null);
        setLiveHr(null);
      });
      const server = await device.gatt.connect();
      setDeviceName(device.name || 'Watch');

      const hrService = await server.getPrimaryService(HEART_RATE_SERVICE);
      const hrChar = await hrService.getCharacteristic(HEART_RATE_MEASUREMENT);
      hrChar.addEventListener('characteristicvaluechanged', (e: any) => setLiveHr(parseHeartRate(e.target.value)));
      await hrChar.startNotifications();

      try {
        const bService = await server.getPrimaryService(BATTERY_SERVICE);
        const bChar = await bService.getCharacteristic(BATTERY_LEVEL);
        setBattery((await bChar.readValue()).getUint8(0));
      } catch {
        setBattery(null); // not every watch shares its battery level
      }
    } catch (e: any) {
      if (e?.name !== 'NotFoundError') {
        setError('Could not connect. Make sure heart-rate sharing is on in your watch, then try again.');
      }
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = () => {
    try {
      deviceRef.current?.gatt?.disconnect();
    } catch {
      /* ignore */
    }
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
    flash('Heart rate saved');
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
    flash('Reading saved');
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

      <h1 className="text-xl font-bold">Care Watch</h1>

      {/* Connect */}
      <section className="rounded-2xl border border-slate-200 p-4 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
            <Watch className="w-6 h-6" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold">{deviceName || 'No watch connected'}</p>
            {deviceName && battery !== null && (
              <p className="text-xs text-slate-500 flex items-center gap-1">
                <Battery className="w-3.5 h-3.5" /> {battery}%
              </p>
            )}
          </div>
          {deviceName ? (
            <button onClick={disconnect} className="px-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700">
              Disconnect
            </button>
          ) : (
            <button
              onClick={connect}
              disabled={!bluetoothSupported || connecting}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-bold flex items-center gap-1.5"
            >
              <Bluetooth className="w-4 h-4" />
              {connecting ? 'Connecting…' : 'Connect'}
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
              Save
            </button>
          </div>
        )}

        {error && <p className="text-sm text-rose-600">{error}</p>}

        {!bluetoothSupported && (
          <p className="text-sm text-slate-600 flex items-start gap-2">
            <BluetoothOff className="w-4 h-4 mt-0.5 shrink-0" />
            This browser can't connect to watches. Use Chrome on Android or a computer, or add your readings below.
          </p>
        )}

        <ol className="text-sm text-slate-600 space-y-1 list-decimal pl-5">
          <li>Turn on Bluetooth on your phone.</li>
          <li>On your watch, turn on heart-rate sharing (often called "Broadcast heart rate").</li>
          <li>Tap Connect and choose your watch.</li>
        </ol>
      </section>

      {/* Manual reading */}
      <section className="rounded-2xl border border-slate-200 p-4 space-y-3">
        <h2 className="font-semibold">Add a reading from your watch</h2>
        <form onSubmit={saveManual} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">Heart rate (bpm)</span>
              <input type="number" inputMode="numeric" min={20} max={250} value={hr} onChange={(e) => setHr(e.target.value)} className={input} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">Oxygen SpO₂ (%)</span>
              <input type="number" inputMode="numeric" min={50} max={100} value={spo2} onChange={(e) => setSpo2(e.target.value)} className={input} />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">Blood pressure</span>
              <div className="flex items-center gap-1.5">
                <input type="number" inputMode="numeric" placeholder="120" min={60} max={260} value={sys} onChange={(e) => setSys(e.target.value)} className={input} />
                <span className="text-slate-400">/</span>
                <input type="number" inputMode="numeric" placeholder="80" min={30} max={160} value={dia} onChange={(e) => setDia(e.target.value)} className={input} />
              </div>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-slate-600">Temperature (°C)</span>
              <input type="number" inputMode="decimal" step="0.1" min={30} max={45} value={temp} onChange={(e) => setTemp(e.target.value)} className={input} />
            </label>
          </div>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold flex items-center justify-center gap-1.5">
            <Plus className="w-4 h-4" />
            Save reading
          </button>
        </form>
      </section>

      {/* History */}
      {myReadings.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-semibold">Recent readings</h2>
          <div className="divide-y divide-slate-100 border-y border-slate-100">
            {myReadings.map((v) => (
              <div key={v.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <div className="flex flex-wrap gap-x-4 gap-y-0.5">
                  {v.heartRate !== undefined && <span>❤ {v.heartRate} bpm</span>}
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
