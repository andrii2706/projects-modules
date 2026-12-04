import type { Routes } from '@angular/router';
import { sessionGuard } from './shared/guards/session.guard';
import { termsGuard } from './shared/guards/terms.guard';
import { adminGuard } from './shared/guards/admin.guard';

const T = 'Керування проєктами';

export const routes: Routes = [
  {
    path: 'login',
    title: `Вхід · ${T}`,
    loadComponent: () => import('./pages/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'signup',
    title: `Реєстрація компанії · ${T}`,
    loadComponent: () => import('./pages/signup/signup.component').then((m) => m.SignupComponent),
  },
  {
    path: 'signup/confirm',
    title: `Підтвердження реєстрації · ${T}`,
    loadComponent: () =>
      import('./pages/signup-confirm/signup-confirm.component').then(
        (m) => m.SignupConfirmComponent,
      ),
  },
  {
    path: 'forgot',
    title: `Новий пароль · ${T}`,
    loadComponent: () => import('./pages/forgot/forgot.component').then((m) => m.ForgotComponent),
  },
  {
    path: 'reset',
    title: `Новий пароль · ${T}`,
    loadComponent: () => import('./pages/reset/reset.component').then((m) => m.ResetComponent),
  },
  {
    path: 'invite',
    title: `Запрошення · ${T}`,
    loadComponent: () => import('./pages/invite/invite.component').then((m) => m.InviteComponent),
  },
  {
    path: 'unsubscribe',
    title: `Відписка · ${T}`,
    loadComponent: () =>
      import('./pages/unsubscribe/unsubscribe.component').then((m) => m.UnsubscribeComponent),
  },
  {
    path: 'offer',
    title: `Публічна оферта · ${T}`,
    loadComponent: () => import('./pages/offer/offer.component').then((m) => m.OfferComponent),
  },
  {
    path: 'signin',
    title: `Вхід · ${T}`,
    loadComponent: () => import('./pages/signin/signin.component').then((m) => m.SignInComponent),
  },
  {
    path: '',
    canActivate: [sessionGuard],
    canActivateChild: [termsGuard],
    loadComponent: () => import('./layout/shell/shell.component').then((m) => m.ShellComponent),
    children: [
      {
        path: 'terms',
        title: `Оферта · ${T}`,
        loadComponent: () => import('./pages/terms/terms.component').then((m) => m.TermsComponent),
      },
      {
        path: '',
        pathMatch: 'full',
        title: `Проєкти · ${T}`,
        loadComponent: () => import('./pages/home/home.component').then((m) => m.HomeComponent),
      },
      {
        path: 'dashboard',
        title: `Дашборд · ${T}`,
        loadComponent: () =>
          import('./pages/dashboard/dashboard.component').then((m) => m.DashboardComponent),
      },
      {
        path: 'workload',
        title: `Завантаження · ${T}`,
        loadComponent: () =>
          import('./pages/workload/workload.component').then((m) => m.WorkloadComponent),
      },
      {
        path: 'notifications',
        title: `Сповіщення · ${T}`,
        loadComponent: () =>
          import('./pages/notifications/notifications.component').then(
            (m) => m.NotificationsComponent,
          ),
      },
      {
        path: 'access',
        title: `Доступ · ${T}`,
        loadComponent: () =>
          import('./pages/access/access.component').then((m) => m.AccessComponent),
      },
      {
        path: 'company',
        title: `Компанія · ${T}`,
        loadComponent: () =>
          import('./pages/company/company.component').then((m) => m.CompanyComponent),
      },
      {
        path: 'billing',
        title: `Оплата · ${T}`,
        loadComponent: () =>
          import('./pages/billing/billing.component').then((m) => m.BillingComponent),
      },
      {
        path: 'billing/admin',
        title: `Оплати модуля · ${T}`,
        loadComponent: () =>
          import('./pages/vendor-billing/vendor-billing.component').then(
            (m) => m.VendorBillingComponent,
          ),
      },
      // the main administrator (as in «Військовий облік»): every company, every account, the journal
      {
        path: 'admin',
        canActivate: [adminGuard],
        children: [
          { path: '', pathMatch: 'full', redirectTo: 'companies' },
          {
            path: 'companies',
            title: `Компанії · ${T}`,
            loadComponent: () =>
              import('./pages/admin/companies/admin-companies.component').then(
                (m) => m.AdminCompaniesComponent,
              ),
          },
          {
            path: 'users',
            title: `Користувачі · ${T}`,
            loadComponent: () =>
              import('./pages/admin/users/admin-users.component').then(
                (m) => m.AdminUsersComponent,
              ),
          },
          {
            path: 'activity',
            title: `Журнал · ${T}`,
            loadComponent: () =>
              import('./pages/admin/activity/admin-activity.component').then(
                (m) => m.AdminActivityComponent,
              ),
          },
        ],
      },
      {
        path: 'new',
        title: `Новий проєкт · ${T}`,
        loadComponent: () =>
          import('./pages/project-new/project-new.component').then((m) => m.ProjectNewComponent),
      },
      {
        path: 'p/:key',
        title: `Дошка · ${T}`,
        loadComponent: () => import('./pages/board/board.component').then((m) => m.BoardComponent),
      },
      {
        path: 'p/:key/settings',
        title: `Налаштування проєкту · ${T}`,
        loadComponent: () =>
          import('./pages/project-settings/project-settings.component').then(
            (m) => m.ProjectSettingsComponent,
          ),
      },
      {
        path: 'i/:ref',
        title: `Задача · ${T}`,
        loadComponent: () => import('./pages/issue/issue.component').then((m) => m.IssueComponent),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
