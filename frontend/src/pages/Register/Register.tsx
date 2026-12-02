import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AuthLayout } from '../../components/AuthLayout/AuthLayout'
import { BrandMark } from '../../components/BrandMark/BrandMark'
import { Button } from '../../components/Button/Button'
import { Input } from '../../components/Input/Input'
import { PasswordToggle } from '../../components/PasswordToggle/PasswordToggle'
import { register as registerUser } from '../../api/auth'
import { useAuth } from '../../auth/AuthContext'
import { resolveReturnPath } from '../../auth/returnPath'
import { getApiErrorMessage } from '../../api/errors'
import { HOME_PATH } from '../../router/paths'
import { registerSchema, type RegisterFormValues } from './register.schema'
import './Register.css'

export function Register() {
  const navigate = useNavigate()
  const location = useLocation()
  const { setSession } = useAuth()
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const destination = resolveReturnPath(location.state)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
  })

  const onSubmit = async (values: RegisterFormValues) => {
    setServerError(null)
    try {
      const auth = await registerUser({
        username: values.username,
        password: values.password,
        firstName: values.firstName,
        lastName: values.lastName,
      })
      setSession(auth)
      navigate(destination, destination === HOME_PATH ? undefined : { replace: true })
    } catch (error) {
      setServerError(
        getApiErrorMessage(error) ?? 'No pudimos conectar con el servidor. Intentá de nuevo.',
      )
    }
  }

  return (
    <AuthLayout>
      <div className="register-card">
        <BrandMark variant="auth" />
        <h1 className="register-card__title">Crear cuenta</h1>

        <form className="register-card__form" onSubmit={handleSubmit(onSubmit)} noValidate>
          <div className="register-card__row">
            <Input label="Nombre" error={errors.firstName?.message} {...register('firstName')} />
            <Input label="Apellido" error={errors.lastName?.message} {...register('lastName')} />
          </div>

          <Input
            label="Usuario"
            autoComplete="username"
            error={errors.username?.message}
            {...register('username')}
          />

          <Input
            label="Contraseña"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            error={errors.password?.message}
            rightElement={
              <PasswordToggle
                visible={showPassword}
                onToggle={() => setShowPassword((value) => !value)}
              />
            }
            {...register('password')}
          />

          <Input
            label="Confirmar contraseña"
            type={showConfirmPassword ? 'text' : 'password'}
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            rightElement={
              <PasswordToggle
                visible={showConfirmPassword}
                onToggle={() => setShowConfirmPassword((value) => !value)}
              />
            }
            {...register('confirmPassword')}
          />

          {serverError && (
            <p className="register-card__error" role="alert">
              {serverError}
            </p>
          )}

          <Button type="submit" loading={isSubmitting}>
            Crear cuenta
          </Button>
        </form>

        <p className="register-card__footer">
          ¿Ya tenés cuenta? <Link to="/login" state={location.state} viewTransition>Iniciá sesión</Link>
        </p>
        <p className="register-card__explore">
          <Link to={HOME_PATH} viewTransition>
            ← Explorar catálogo sin ingresar
          </Link>
        </p>
      </div>
    </AuthLayout>
  )
}
