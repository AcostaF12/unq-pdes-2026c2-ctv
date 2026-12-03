import { z } from 'zod'
import type { TravelPackagePayload } from '../../api/packages'

export function buildPackageSchema(requireAgency: boolean) {
  return z.object({
    name: z.string().trim().min(1, 'Ingresá el nombre').max(160, 'El nombre no puede superar los 160 caracteres.'),
    agencyId: requireAgency ? z.string().min(1, 'Elegí una agencia') : z.string(),
    hotelId: z.string().min(1, 'Elegí un hotel'),
    outboundFlightId: z.string().min(1, 'Elegí el vuelo de ida'),
    returnFlightId: z.string().min(1, 'Elegí el vuelo de vuelta'),
    price: z
      .string()
      .trim()
      .min(1, 'Ingresá el precio')
      .refine((value) => Number.isFinite(Number(value)) && Number(value) > 0, 'El precio debe ser mayor a 0')
      .refine((value) => !value || Number(value) <= 9999999999.99, 'El precio no puede superar USD 9999999999.99.')
      .refine((value) => !value || /^\d+(?:\.\d{1,2})?$/.test(value), 'Usá un precio con hasta dos decimales.'),
  })
}

export type PackageFormValues = z.infer<ReturnType<typeof buildPackageSchema>>

export function toPackagePayload(values: PackageFormValues, includeAgency: boolean): TravelPackagePayload {
  return {
    name: values.name.trim(),
    hotelId: Number(values.hotelId),
    outboundFlightId: Number(values.outboundFlightId),
    returnFlightId: Number(values.returnFlightId),
    price: Number(values.price),
    ...(includeAgency ? { agencyId: Number(values.agencyId) } : {}),
  }
}
