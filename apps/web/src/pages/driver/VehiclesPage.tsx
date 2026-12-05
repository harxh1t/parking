import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  createVehicleSchema,
  VEHICLE_TYPES,
  type CreateVehicleInput,
  type VehicleType,
} from '@smart-parking/shared';
import { Car, Plus, Trash2 } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/api/client';

interface Vehicle {
  id: string;
  plateNumber: string;
  type: VehicleType;
  label: string | null;
}

export function VehiclesPage() {
  const queryClient = useQueryClient();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: vehicles, isLoading } = useQuery({
    queryKey: ['vehicles'],
    queryFn: () => apiRequest<Vehicle[]>('/vehicles'),
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateVehicleInput>({
    resolver: zodResolver(createVehicleSchema),
    defaultValues: { type: 'FOUR_WHEELER' },
  });

  const createMut = useMutation({
    mutationFn: (input: CreateVehicleInput) =>
      apiRequest<Vehicle>('/vehicles', { method: 'POST', body: JSON.stringify(input) }),
    onSuccess: () => {
      setErrorMsg(null);
      reset({ plateNumber: '', type: 'FOUR_WHEELER', label: '' });
      queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to add vehicle');
    },
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiRequest(`/vehicles/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['vehicles'] }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Vehicles</h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your registered vehicles for quick slot booking.
        </p>
      </div>

      <form
        onSubmit={handleSubmit((v) => createMut.mutate(v))}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h2 className="text-base font-semibold text-slate-900">Add a vehicle</h2>
        {errorMsg && (
          <div role="alert" className="mt-3 rounded bg-red-50 p-2.5 text-sm text-red-700">
            {errorMsg}
          </div>
        )}
        <div className="mt-4 grid gap-4 sm:grid-cols-4">
          <div>
            <label htmlFor="plateNumber" className="block text-xs font-medium text-slate-700">
              Plate Number
            </label>
            <input
              id="plateNumber"
              placeholder="KA01AB1234"
              {...register('plateNumber')}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm uppercase"
            />
            {errors.plateNumber && (
              <p className="mt-1 text-xs text-red-600">{errors.plateNumber.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="type" className="block text-xs font-medium text-slate-700">
              Vehicle Type
            </label>
            <select
              id="type"
              {...register('type')}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {VEHICLE_TYPES.map((vt) => (
                <option key={vt} value={vt}>
                  {vt.replace('_', ' ')}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="label" className="block text-xs font-medium text-slate-700">
              Nickname (optional)
            </label>
            <input
              id="label"
              placeholder="Daily Commuter"
              {...register('label')}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={isSubmitting || createMut.isPending}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add Vehicle</span>
            </button>
          </div>
        </div>
      </form>

      {isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          Loading vehicles...
        </div>
      ) : vehicles?.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          No vehicles added yet. Add one above to book a parking slot.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {vehicles?.map((v) => (
            <div
              key={v.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <Car className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="font-semibold text-slate-900">{v.plateNumber}</div>
                  <div className="text-xs text-slate-500">
                    {v.type.replace('_', ' ')} {v.label ? `· ${v.label}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label={`Delete ${v.plateNumber}`}
                onClick={() => deleteMut.mutate(v.id)}
                className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
