package com.jeju.inventory.common;

import java.io.IOException;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.resource.PathResourceResolver;

/**
 * 화면과 API를 한 주소로 배포할 때(jar 안 static/, pom의 bundle-frontend) 화면 주소에서 새로고침해도 화면이 뜨게 한다.
 * 화면은 브라우저 안에서 주소를 바꾸므로(/admin/stock 등) 서버에는 그런 파일이 없다. 파일이 없고 /api 주소도 아니면
 * index.html을 내주어 화면이 다시 그 주소를 그리게 한다. /api 주소는 그대로 두어, 없는 API는 404로 남는다.
 * 개발 PC처럼 static/이 비어 있으면 index.html도 없으니 지금처럼 404다.
 */
@Configuration
public class SpaFallbackConfig implements WebMvcConfigurer {

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/**")
                .addResourceLocations("classpath:/static/")
                .resourceChain(true)
                .addResolver(new PathResourceResolver() {
                    @Override
                    protected Resource getResource(String resourcePath, Resource location) throws IOException {
                        Resource requested = location.createRelative(resourcePath);
                        if (requested.exists() && requested.isReadable()) {
                            return requested;
                        }
                        if (resourcePath.startsWith("api/") || resourcePath.equals("api")) {
                            return null;
                        }
                        Resource index = location.createRelative("index.html");
                        return index.exists() && index.isReadable() ? index : null;
                    }
                });
    }
}
