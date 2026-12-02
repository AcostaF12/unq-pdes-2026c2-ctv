package unq.pdes.backend.service

import org.springframework.security.authentication.AuthenticationManager
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken
import org.springframework.security.core.AuthenticationException
import org.springframework.stereotype.Service
import unq.pdes.backend.metrics.DomainMetrics
import unq.pdes.backend.model.user.User

@Service
class AuthService(
    private val authenticationManager: AuthenticationManager,
    private val userService: UserService,
    private val jwtService: JwtService,
    private val metrics: DomainMetrics,
) {
    fun register(
        username: String,
        password: String,
        firstName: String,
        lastName: String,
    ): Pair<String, User> {
        val user = userService.register(username, password, firstName, lastName)
        metrics.registration()
        return jwtService.generateToken(user) to user
    }

    fun login(
        username: String,
        password: String,
    ): Pair<String, User> {
        try {
            authenticationManager.authenticate(UsernamePasswordAuthenticationToken(username, password))
        } catch (ex: AuthenticationException) {
            metrics.login(succeeded = false)
            throw ex
        }
        val user = userService.findByUsername(username)
        metrics.login(succeeded = true)
        return jwtService.generateToken(user) to user
    }
}
