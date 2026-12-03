import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom'
import { Login } from '../pages/Login/Login'
import { Register } from '../pages/Register/Register'
import { NotFound } from '../pages/NotFound/NotFound'
import { ErrorPage } from '../pages/Error/ErrorPage'
import { PackageList } from '../pages/Packages/PackageList'
import { PackageDetail } from '../pages/Packages/PackageDetail'
import { Flights } from '../pages/Flights/Flights'
import { Hotels } from '../pages/Hotels/Hotels'
import { HotelDetail } from '../pages/HotelDetail/HotelDetail'
import { AppShell } from '../components/AppShell/AppShell'
import { RequireAuth } from '../auth/RequireAuth'
import { RequireAdmin } from '../auth/RequireAdmin'
import { RequireAgency, RequireBuyer, RequireBuyerOrAgency } from '../auth/RequireRole'
import { RequireGuest } from '../auth/RequireGuest'
import { HOME_PATH } from './paths'
import { adminRoute } from './adminRoutes'
import { lazyPage } from './lazyPage'

const Favorites = lazyPage(() => import('../pages/Favorites/Favorites'), 'Favorites')
const Purchases = lazyPage(() => import('../pages/Purchases/Purchases'), 'Purchases')
const PurchaseDetail = lazyPage(() => import('../pages/Purchases/PurchaseDetail'), 'PurchaseDetail')
const AgencyPackages = lazyPage(() => import('../pages/Agency/AgencyPackages'), 'AgencyPackages')
const AgencySales = lazyPage(() => import('../pages/Purchases/AgencySales'), 'AgencySales')
const HotelForm = lazyPage(() => import('../pages/HotelForm/HotelForm'), 'HotelForm')
const Profile = lazyPage(() => import('../pages/Profile/Profile'), 'Profile')

const router = createBrowserRouter([
  {
    path: '/',
    errorElement: <ErrorPage />,
    children: [
      { index: true, element: <Navigate to={HOME_PATH} replace /> },
      {
        path: 'login',
        element: (
          <RequireGuest>
            <Login />
          </RequireGuest>
        ),
      },
      {
        path: 'register',
        element: (
          <RequireGuest>
            <Register />
          </RequireGuest>
        ),
      },
      {
        element: <AppShell />,
        children: [
          { path: 'trips', element: <PackageList /> },
          { path: 'trips/:id', element: <PackageDetail /> },
          { path: 'flights', element: <Flights /> },
          {
            path: 'favorites',
            element: (
              <RequireAuth>
                <RequireBuyer>
                  <Favorites />
                </RequireBuyer>
              </RequireAuth>
            ),
          },
          {
            path: 'purchases',
            element: (
              <RequireAuth>
                <RequireBuyer>
                  <Purchases />
                </RequireBuyer>
              </RequireAuth>
            ),
          },
          {
            path: 'purchases/:id',
            element: (
              <RequireAuth>
                <RequireBuyerOrAgency>
                  <PurchaseDetail />
                </RequireBuyerOrAgency>
              </RequireAuth>
            ),
          },
          {
            path: 'agency',
            element: (
              <RequireAuth>
                <RequireAgency>
                  <AgencyPackages />
                </RequireAgency>
              </RequireAuth>
            ),
          },
          {
            path: 'agency/sales',
            element: (
              <RequireAuth>
                <RequireAgency>
                  <AgencySales />
                </RequireAgency>
              </RequireAuth>
            ),
          },
          { path: 'hotels', element: <Hotels /> },
          {
            path: 'hotels/new',
            element: (
              <RequireAuth>
                <RequireAdmin>
                  <HotelForm />
                </RequireAdmin>
              </RequireAuth>
            ),
          },
          { path: 'hotels/:id', element: <HotelDetail /> },
          {
            path: 'hotels/:id/edit',
            element: (
              <RequireAuth>
                <RequireAdmin>
                  <HotelForm />
                </RequireAdmin>
              </RequireAuth>
            ),
          },
          {
            element: <RequireAuth>{adminRoute.element}</RequireAuth>,
            path: adminRoute.path,
            children: adminRoute.children,
          },
          {
            path: 'profile',
            element: (
              <RequireAuth>
                <Profile />
              </RequireAuth>
            ),
          },
        ],
      },
      { path: 'test-error', element: <ErrorPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
