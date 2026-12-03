# nginx of «Керування проєктами» (docker compose of the domain — see the portal repository)
FROM nginx:1.27-alpine
ENV PROJECTS_WEB=projects-web:4000 PROJECTS_API=projects-api:3000
COPY default.conf.template /etc/nginx/templates/default.conf.template
EXPOSE 8080
