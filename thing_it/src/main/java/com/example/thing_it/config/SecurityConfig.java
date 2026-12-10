
package com.example.thing_it.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.web.SecurityFilterChain;

@Configuration
public class SecurityConfig {

    @Bean
    public SecurityFilterChain filterChain(
            HttpSecurity http) throws Exception {
        http
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(
                                "/signup",
                                "/login",
                                "/css/**",
                                "/js/**",
                                "/img/**",
                                "/api/**"
                        ).permitAll()
                        .anyRequest().permitAll()
                )
            .formLogin(form -> form
                .loginPage("/login")                 // GET: 로그인 화면
                .loginProcessingUrl("/login")        // POST: 시큐리티가 처리
                .usernameParameter("userid")
                .passwordParameter("password")
                .defaultSuccessUrl("/", true)
                // 로그인 실패 처리
                    .failureHandler((request, response, exception) -> {
                        String errorMessage ="사용자가 없거나 비밀번호가 틀렸습니다.";
                        /*오류 파악후 오류문구 구분해서 띄우기
                        Throwable cause = exception;
                        // 예외 내부 원인 확인
                        while (cause.getCause() != null) {
                            cause = cause.getCause();
                        }
                        String errorMessage = exception.getMessage();

                        if (cause instanceof UsernameNotFoundException) {
                            errorMessage = cause.getMessage();
                        }else if (exception instanceof BadCredentialsException) {
                            errorMessage = "비밀번호가 일치하지 않습니다.";
                        }*/

                        request.getSession().setAttribute("loginError", errorMessage);

                        response.sendRedirect("/login?error");
                    })
                .permitAll()


        )
                .logout(logout -> logout
                        .logoutUrl("/logout")
                        .logoutSuccessUrl("/login?logout")
                        .invalidateHttpSession(true)
                        .deleteCookies("JSESSIONID")
                );

        // CSRF 보호는 기본 설정대로 유지합니다.
        return http.build();
    }
}
