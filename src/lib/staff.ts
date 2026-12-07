import { HealthcareWorker } from '../types';

/** Only doctors take voice and video calls. Nurses, nannies and other carers are text only. */
export const canCall = (w?: Pick<HealthcareWorker, 'profession'> | null) =>
  !w?.profession || w.profession === 'Doctor';
