import { type RouteObject } from 'react-router-dom'
import { RequireAdmin } from '../auth/RequireAdmin'
import { AdminLayout } from '../pages/Admin/AdminLayout'
import { lazyPage } from './lazyPage'

const AdminAudit = lazyPage(() => import('../pages/Admin/AdminAudit'), 'AdminAudit')
const AdminHome = lazyPage(() => import('../pages/Admin/AdminHome'), 'AdminHome')
const AdminPackages = lazyPage(() => import('../pages/Admin/AdminPackages'), 'AdminPackages')
const AdminFlights = lazyPage(() => import('../pages/Admin/AdminFlights'), 'AdminFlights')
const AdminUsers = lazyPage(() => import('../pages/Admin/AdminUsers'), 'AdminUsers')
const AdminAgencies = lazyPage(() => import('../pages/Admin/AdminAgencies'), 'AdminAgencies')
const AdminSales = lazyPage(() => import('../pages/Admin/AdminSales'), 'AdminSales')
const PurchaseDetail = lazyPage(() => import('../pages/Purchases/PurchaseDetail'), 'PurchaseDetail')

const QueryUsers = lazyPage(() => import('../pages/Admin/AdminQueries'), 'AdminUsers')
const AdminFavorites = lazyPage(() => import('../pages/Admin/AdminQueries'), 'AdminFavorites')
const AdminReviews = lazyPage(() => import('../pages/Admin/AdminQueries'), 'AdminReviews')
const AdminPurchases = lazyPage(() => import('../pages/Admin/AdminQueries'), 'AdminPurchases')
const AdminReports = lazyPage(() => import('../pages/Admin/AdminReports'), 'AdminReports')
const AdminSystem = lazyPage(() => import('../pages/Admin/AdminSystem'), 'AdminSystem')
const AdminHotels = lazyPage(() => import('../pages/Admin/AdminHotels'), 'AdminHotels')
const HotelForm = lazyPage(() => import('../pages/HotelForm/HotelForm'), 'HotelForm')

export const adminRoute: RouteObject = {
  path: 'admin',
  element: (
    <RequireAdmin>
      <AdminLayout />
    </RequireAdmin>
  ),
  children: [
    { index: true, element: <AdminHome /> },
    { path: 'hotels', element: <AdminHotels /> },
    { path: 'hotels/new', element: <HotelForm /> },
    { path: 'hotels/:id/edit', element: <HotelForm /> },
    { path: 'packages', element: <AdminPackages /> },
    { path: 'flights', element: <AdminFlights /> },
    { path: 'users', element: <AdminUsers /> },
    { path: 'agencies', element: <AdminAgencies /> },
    { path: 'queries/users', element: <QueryUsers /> },
    { path: 'favorites', element: <AdminFavorites /> },
    { path: 'reviews', element: <AdminReviews /> },
    { path: 'purchases', element: <AdminPurchases /> },
    { path: 'reports', element: <AdminReports /> },
    { path: 'system', element: <AdminSystem /> },
    { path: 'audit', element: <AdminAudit /> },
    { path: 'sales', element: <AdminSales /> },
    { path: 'sales/:id', element: <PurchaseDetail /> },
  ],
}
