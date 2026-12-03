import { Link } from 'react-router-dom'
import { BuildingIcon, PlaneIcon, SparklesIcon } from '../Icons/Icons'
import { FLIGHTS_PATH, HOME_PATH } from '../../router/paths'
import './ServiceTabs.css'

export type ServiceTabKey = 'packages' | 'flights' | 'hotels'

interface Props {
  active: ServiceTabKey
}

const SERVICES: Array<{
  key: ServiceTabKey
  label: string
  hint: string
  to: string
  icon: typeof SparklesIcon
}> = [
  {
    key: 'packages',
    label: 'Paquetes',
    hint: 'Vuelo + hotel',
    to: HOME_PATH,
    icon: SparklesIcon,
  },
  {
    key: 'flights',
    label: 'Vuelos',
    hint: 'Tramos en vivo',
    to: FLIGHTS_PATH,
    icon: PlaneIcon,
  },
  {
    key: 'hotels',
    label: 'Hoteles',
    hint: 'Alojamientos',
    to: '/hotels',
    icon: BuildingIcon,
  },
]

export function ServiceTabs({ active }: Props) {
  return (
    <nav className="service-tabs" aria-label="Tipo de servicio turístico">
      {SERVICES.map(({ key, label, hint, to, icon: Icon }) => {
        const isActive = key === active
        return (
          <Link
            key={key}
            to={to}
            viewTransition
            className={isActive ? 'service-tabs__item service-tabs__item--active' : 'service-tabs__item'}
            aria-current={isActive ? 'page' : undefined}
          >
            <span className="service-tabs__icon" aria-hidden="true">
              <Icon size={16} />
            </span>
            <span className="service-tabs__text">
              <span className="service-tabs__label">{label}</span>
              <span className="service-tabs__hint">{hint}</span>
            </span>
          </Link>
        )
      })}
    </nav>
  )
}
