import { HttpBackend } from '@angular/common/http';
import { type ApplicationConfig, mergeApplicationConfig } from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';
import { SsrApiBackend } from './shared/backends/ssr-api.backend';
import { LOCAL_API_URL } from './shared/constants/dev.constants';
import { API_INTERNAL_URL } from './shared/tokens/api.tokens';

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    // SSR requests to the API go to the internal address with the user's cookie (see SsrApiBackend)
    { provide: HttpBackend, useClass: SsrApiBackend },
    {
      provide: API_INTERNAL_URL,
      useFactory: () =>
        process.env['SSR_API_BASE'] ?? process.env['API_INTERNAL_URL'] ?? LOCAL_API_URL,
    },
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
