# BLAKVS Óptica

Sistema web para administrar clientes, recetas visuales, catálogo, inventario, ventas, citas, pagos, reportes y configuración de una óptica.

## Tecnologías

- React
- Vite
- Firebase Authentication
- Cloud Firestore
- Firebase Hosting
- Tailwind CSS

## Abrir el proyecto

```bash
npm install
npm run dev
```

La aplicación local se abre normalmente en `http://localhost:5173`.

## Configuración

El apartado de Configuración permite:

- Guardar el nombre, teléfono y dirección de la sucursal.
- Guardar el nombre y correo de contacto del administrador.
- Cambiar la contraseña del usuario que inició sesión.

Los datos generales se guardan en la colección `settings`, documento `general`, de Firestore.

## Generar la versión de producción

```bash
npm run build
```

## Publicar en Firebase

Para publicar el sitio y las reglas de Firestore:

```bash
firebase deploy
```

Para publicar solamente la página:

```bash
firebase deploy --only hosting
```

## Trabajo en equipo

Cada integrante debe usar su propia cuenta de GitHub, crear una rama, hacer commits de su módulo y enviar un Pull Request al repositorio principal.
