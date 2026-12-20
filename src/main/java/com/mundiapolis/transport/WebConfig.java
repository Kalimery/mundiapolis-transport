package com.mundiapolis.transport;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** Entry points: "/" is the student app, "/admin" is the back-office, "/track" is the driver GPS link page. */
@Configuration
public class WebConfig implements WebMvcConfigurer {
    @Override
    public void addViewControllers(ViewControllerRegistry r) {
        r.addViewController("/").setViewName("forward:/student/index.html");
        r.addViewController("/student").setViewName("forward:/student/index.html");
        r.addViewController("/student/").setViewName("forward:/student/index.html");
        r.addViewController("/admin").setViewName("forward:/admin/index.html");
        r.addViewController("/admin/").setViewName("forward:/admin/index.html");
        r.addViewController("/track").setViewName("forward:/track/index.html");
        r.addViewController("/track/").setViewName("forward:/track/index.html");
    }
}
