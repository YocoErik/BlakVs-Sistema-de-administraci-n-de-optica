// Hooks de React usados para guardar datos, cargar información y reutilizar funciones.
import { useState, useEffect, useCallback } from "react";
// Funciones de Firestore para consultar, agregar, editar y eliminar documentos.
import { collection, getDocs, addDoc, updateDoc, doc, deleteDoc, writeBatch, getDoc, setDoc } from "firebase/firestore";
// Funciones de Firebase Authentication para el inicio de sesión y el cambio de contraseña.
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from "firebase/auth"; 
// Servicios de Firebase que se inicializan en firebase.js.
import { db as firestoreDb, auth } from "./firebase"; 

// Iconos utilizados en el menú, botones, tarjetas y mensajes.
import {
  Search, Users, Eye, Glasses, ShoppingCart, Package, CalendarDays,
  CreditCard, BarChart3, Settings, Bell, FileText, DollarSign,
  AlertTriangle, Edit, Trash2, Lock, Building2, User,
  CheckCircle, XCircle, Download, LogOut, ClipboardList, X
} from "lucide-react";

// Estructura inicial de los datos antes de descargarlos desde Firestore.
const initialDb = {
  clients: [], inventory: [], appointments: [], sales: [], recipes: [], payments: []
};

// Opciones que aparecen en el menú lateral de la aplicación.
const modules = [
  { name: "Inicio", icon: BarChart3 }, { name: "Clientes", icon: Users },
  { name: "Recetas visuales", icon: Eye }, { name: "Catálogo de lentes", icon: Glasses },
  { name: "Ventas", icon: ShoppingCart }, { name: "Inventario", icon: Package },
  { name: "Citas", icon: CalendarDays }, { name: "Pagos", icon: CreditCard },
  { name: "Reportes", icon: FileText }, { name: "Configuración", icon: Settings },
];


// =====================================================
// FUNCIONES AUXILIARES
// =====================================================

// A partir de cinco unidades el producto se considera con bajo stock.
const LOW_STOCK_LIMIT = 5;

// Normaliza textos para que las búsquedas no dependan de mayúsculas o espacios.
const normalizeText = (value) => String(value ?? "").trim().toLowerCase();

// Deja solamente los números de un teléfono para poder validar su longitud.
const phoneDigits = (value) => String(value ?? "").replace(/\D/g, "");

// Revisa que el correo tenga una estructura básica válida.
const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value ?? "").trim());

// Define el estado del producto según la cantidad disponible.
const getStockStatus = (stock) => {
  const amount = Number(stock);
  if (amount <= 0) return "Agotado";
  if (amount <= LOW_STOCK_LIMIT) return "Bajo stock";
  return "Disponible";
};

// Da formato de pesos mexicanos a los importes mostrados en pantalla.
const formatCurrency = (value) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" }).format(Number(value) || 0);

// Busca el folio más alto y genera el siguiente número de venta.
const getNextSaleFolio = (sales) => {
  const highest = sales.reduce((max, sale) => {
    const current = Number(String(sale.folio ?? "").replace(/\D/g, ""));
    return Number.isFinite(current) ? Math.max(max, current) : max;
  }, 0);
  return `V-${String(highest + 1).padStart(3, "0")}`;
};

// Evita que los datos escritos por el usuario se interpreten como etiquetas HTML.
const escapeHtml = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

// Construye el contenido que se abre en una ventana para imprimir o guardar como PDF.
const buildPrintableReport = (db) => {
  const totalSales = db.sales.reduce((sum, sale) => sum + (Number(sale.total) || 0), 0);
  const lowStock = db.inventory.filter((item) => Number(item.stock) <= LOW_STOCK_LIMIT);
  const inventoryRows = db.inventory.map((item) => `
    <tr>
      <td>${escapeHtml(item.product)}</td>
      <td>${escapeHtml(item.category)}</td>
      <td>${escapeHtml(item.stock)}</td>
      <td>${escapeHtml(getStockStatus(item.stock))}</td>
    </tr>`).join("");
  const salesRows = db.sales.map((sale) => `
    <tr>
      <td>${escapeHtml(sale.folio)}</td>
      <td>${escapeHtml(sale.date)}</td>
      <td>${escapeHtml(sale.client)}</td>
      <td>${escapeHtml(sale.product)}</td>
      <td>${escapeHtml(formatCurrency(sale.total))}</td>
    </tr>`).join("");

  return `<!doctype html>
  <html lang="es">
    <head>
      <meta charset="UTF-8" />
      <title>Reporte BLAKVS</title>
      <style>
        body { font-family: Arial, sans-serif; color: #111; margin: 32px; }
        h1 { margin-bottom: 4px; }
        h2 { margin-top: 28px; border-bottom: 2px solid #d4af37; padding-bottom: 6px; }
        .date { color: #555; margin-bottom: 22px; }
        .metrics { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
        .metric { border: 1px solid #ddd; border-radius: 10px; padding: 14px; }
        .metric strong { display: block; font-size: 24px; margin-top: 5px; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th, td { border: 1px solid #ddd; padding: 8px; text-align: left; font-size: 12px; }
        th { background: #111; color: white; }
        .warning { color: #b91c1c; font-weight: bold; }
        @media print { button { display: none; } body { margin: 12mm; } }
      </style>
    </head>
    <body>
      <h1>BLAKVS Óptica</h1>
      <div class="date">Reporte generado el ${escapeHtml(new Date().toLocaleString("es-MX"))}</div>
      <div class="metrics">
        <div class="metric">Clientes<strong>${db.clients.length}</strong></div>
        <div class="metric">Ventas<strong>${db.sales.length}</strong></div>
        <div class="metric">Importe vendido<strong>${escapeHtml(formatCurrency(totalSales))}</strong></div>
        <div class="metric">Bajo stock<strong class="warning">${lowStock.length}</strong></div>
      </div>
      <h2>Inventario</h2>
      <table><thead><tr><th>Producto</th><th>Categoría</th><th>Stock</th><th>Estado</th></tr></thead>
      <tbody>${inventoryRows || '<tr><td colspan="4">Sin productos registrados.</td></tr>'}</tbody></table>
      <h2>Ventas</h2>
      <table><thead><tr><th>Folio</th><th>Fecha</th><th>Cliente</th><th>Producto</th><th>Total</th></tr></thead>
      <tbody>${salesRows || '<tr><td colspan="5">Sin ventas registradas.</td></tr>'}</tbody></table>
    </body>
  </html>`;
};

// =====================================================
// COMPONENTE PRINCIPAL
// =====================================================

export default function App() {
  // Pantalla seleccionada en el menú lateral.
  const [active, setActive] = useState("Inicio");
  // Mensaje temporal que avisa si una operación salió bien o tuvo un error.
  const [notice, setNotice] = useState(null);
  // Copia local de la información descargada desde Firestore.
  const [db, setDb] = useState(initialDb);
  
  // Texto que se comparte con las pantallas para filtrar sus registros.
  const [searchTerm, setSearchTerm] = useState("");

  // Usuario que inició sesión y estado usado mientras Firebase revisa la sesión.
  const [user, setUser] = useState(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  // Muestra un aviso durante unos segundos y después lo oculta.
  const showNotice = useCallback((type, text) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 3500);
  }, []);

  // Escucha los cambios de sesión para mostrar el login o el sistema.
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsCheckingAuth(false);
    });
    return () => unsubscribe();
  }, []);

  // Cuando existe una sesión, se cargan las colecciones principales de Firestore.
  useEffect(() => {
    if (!user) return; 
    const loadData = async () => {
      try {
        const collections = ['clients', 'inventory', 'appointments', 'sales', 'recipes', 'payments'];
        const loadedDb = { ...initialDb };
        // Cada colección se convierte en un arreglo de objetos con su id.
        for (const col of collections) {
          const querySnapshot = await getDocs(collection(firestoreDb, col));
          loadedDb[col] = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        }
        setDb(loadedDb);
      } catch {
        showNotice("error", "Error de conexión a la base de datos.");
      }
    };
    loadData();
  }, [user, showNotice]);

  // Elimina registros. Si se elimina una venta, también se devuelve el producto al inventario.
  const handleDelete = async (collectionName, id) => {
    const confirmed = window.confirm("¿Seguro que deseas eliminar este registro?");
    if (!confirmed) return;

    try {
      // Las ventas requieren una operación en lote para mantener el inventario correcto.
      if (collectionName === "sales") {
        const sale = db.sales.find((item) => item.id === id);
        const inventoryItem = db.inventory.find((item) => item.id === sale?.productId);
        const quantityToRestore = Math.max(1, Number(sale?.quantity) || 1);
        const batch = writeBatch(firestoreDb);

        batch.delete(doc(firestoreDb, "sales", id));

        let restoredStock = null;
        if (inventoryItem) {
          restoredStock = Number(inventoryItem.stock) + quantityToRestore;
          batch.update(doc(firestoreDb, "inventory", inventoryItem.id), {
            stock: restoredStock,
            status: getStockStatus(restoredStock),
          });
        }

        await batch.commit();
        setDb((prev) => ({
          ...prev,
          sales: prev.sales.filter((item) => item.id !== id),
          inventory: inventoryItem
            ? prev.inventory.map((item) =>
                item.id === inventoryItem.id
                  ? { ...item, stock: restoredStock, status: getStockStatus(restoredStock) }
                  : item
              )
            : prev.inventory,
        }));
        showNotice(
          "success",
          inventoryItem
            ? "Venta eliminada y existencias restauradas."
            : "Venta eliminada. Era un registro antiguo sin producto vinculado."
        );
        return;
      }

      await deleteDoc(doc(firestoreDb, collectionName, id));
      setDb((prev) => ({
        ...prev,
        [collectionName]: prev[collectionName].filter((item) => item.id !== id),
      }));
      showNotice("success", "Registro eliminado permanentemente.");
    } catch (error) {
      console.error(error);
      showNotice("error", "Hubo un error al eliminar.");
    }
  };

  // Mientras Firebase revisa la sesión se muestra una pantalla de carga.
  if (isCheckingAuth) return <div className="min-h-screen flex items-center justify-center bg-[#F5F5F5] text-xl font-bold text-[#D4AF37]">Cargando BLAKVS...</div>;
  // Si no hay usuario autenticado, solamente se muestra el formulario de acceso.
  if (!user) return <LoginScreen />;

  return (
    <div className="min-h-screen bg-[#F5F5F5] text-[#111111] p-4 font-sans">
      <div className="mx-auto max-w-7xl overflow-hidden rounded-2xl bg-white shadow-xl border border-zinc-200">
        <div className="flex min-h-[760px]">
          <aside className="w-72 bg-[#0B0B0B] text-white p-5 flex flex-col">
            <div className="mb-8">
              <div className="flex items-center gap-3">
                <img src="/logo.png" alt="Logo BLAKVS" className="h-12 w-12 rounded-2xl object-contain bg-white p-1" />
                <div>
                  <div className="text-3xl font-bold tracking-widest text-[#D4AF37]">BLAKVS</div>
                  <div className="text-xs text-zinc-400">Sistema para óptica</div>
                </div>
              </div>
            </div>
            <nav className="space-y-2 flex-1">
              {modules.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.name;
                return (
                  <button
                    key={item.name}
                    onClick={() => { 
                      setActive(item.name); 
                      setSearchTerm("");
                    }}
                    className={`w-full flex items-center gap-3 rounded-xl px-4 py-3 text-sm transition ${
                      isActive ? "bg-[#D4AF37] text-[#0B0B0B] font-semibold shadow-lg" : "text-zinc-300 hover:bg-zinc-900 hover:text-white"
                    }`}
                  >
                    <Icon size={20} /> {item.name}
                  </button>
                );
              })}
            </nav>
          </aside>

          <main className="flex-1 p-6 overflow-y-auto max-h-[90vh]">
            <Header active={active} searchTerm={searchTerm} setSearchTerm={setSearchTerm} />
            <AlertBanner notice={notice} />
            
            {renderScreen(active, setActive, showNotice, db, setDb, handleDelete, searchTerm)}
          </main>
        </div>
      </div>
    </div>
  );
}

// =====================================================
// INICIO DE SESIÓN
// =====================================================

function LoginScreen() {
  const [error, setError] = useState("");

  // Envía el correo y la contraseña a Firebase Authentication.
  const handleLogin = async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    try {
      await signInWithEmailAndPassword(auth, form.get("email"), form.get("password"));
    } catch { setError("Correo o contraseña incorrectos."); }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F5F5F5] p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8 border border-zinc-200">
        <div className="text-center mb-8">
          <img src="/logo.png" alt="Logo BLAKVS" className="h-20 w-20 rounded-2xl object-contain bg-white p-2 mx-auto mb-4 shadow-sm" />
          <h1 className="text-3xl font-bold tracking-widest text-[#D4AF37]">BLAKVS</h1>
          <p className="text-[#555555] text-sm mt-1">Acceso administrativo</p>
        </div>
        {error && <div className="mb-4 flex items-center gap-2 rounded-xl bg-red-50 text-[#C62828] p-3 text-sm font-semibold border border-red-200"><XCircle size={18} /> {error}</div>}
        <form onSubmit={handleLogin} className="space-y-4">
          <label className="block">
            <span className="text-xs font-semibold text-[#555555]">Correo electrónico</span>
            <input name="email" type="email" required className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-[#D4AF37]" placeholder="admin@blakvs.com" />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-[#555555]">Contraseña</span>
            <input name="password" type="password" required className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-[#D4AF37]" placeholder="••••••••" />
          </label>
          <button type="submit" className="w-full rounded-xl bg-[#0B0B0B] text-white py-3 text-sm font-semibold hover:bg-zinc-800 transition mt-2">Iniciar sesión</button>
        </form>
      </div>
    </div>
  );
}

// Decide qué módulo se muestra de acuerdo con la opción seleccionada.
function renderScreen(active, setActive, showNotice, db, setDb, handleDelete, searchTerm) {
  const props = { active, setActive, showNotice, db, setDb, handleDelete, searchTerm };
  switch (active) {
    case "Inicio": return <HomeScreen {...props} />;
    case "Clientes": return <ClientsScreen {...props} />;
    case "Inventario": return <InventoryScreen {...props} />;
    case "Recetas visuales": return <RecipesScreen {...props} />;
    case "Catálogo de lentes": return <CatalogScreen {...props} />;
    case "Ventas": return <SalesScreen {...props} />;
    case "Citas": return <AppointmentsScreen {...props} />;
    case "Pagos": return <PaymentsScreen {...props} />;
    case "Reportes": return <ReportsScreen {...props} />;
    case "Configuración": return <SettingsScreen {...props} />;
    default: return <HomeScreen {...props} />;
  }
}


// =====================================================
// INICIO Y RESUMEN GENERAL
// =====================================================

function HomeScreen({ setActive, db }) {
  // Productos que necesitan revisión o reposición.
  const lowStockItems = db.inventory.filter((item) => Number(item.stock) <= LOW_STOCK_LIMIT);

  return (
    <>
      <section className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <StatCard icon={Users} title="Clientes" value={db.clients.length} subtitle="Registrados" />
        <StatCard icon={Eye} title="Recetas" value={db.recipes.length} subtitle="Activas" />
        <StatCard icon={DollarSign} title="Ventas" value={db.sales.length} subtitle="Registradas" />
        <StatCard icon={CalendarDays} title="Citas" value={db.appointments.length} subtitle="Programadas" />
      </section>

      {lowStockItems.length > 0 && (
        <section className="mb-6 rounded-2xl border border-red-200 bg-red-50 p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 text-[#C62828]" size={22} />
              <div>
                <h2 className="font-bold text-[#9B1C1C]">Alerta de inventario</h2>
                <p className="text-sm text-red-700">
                  {lowStockItems.length} producto(s) necesitan revisión o reposición.
                </p>
              </div>
            </div>
            <button onClick={() => setActive("Inventario")} className="rounded-xl bg-[#C62828] px-4 py-2 text-sm font-semibold text-white">
              Revisar inventario
            </button>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-3">
            {lowStockItems.slice(0, 6).map((item) => (
              <div key={item.id} className="rounded-xl border border-red-100 bg-white px-3 py-2 text-sm">
                <span className="font-semibold">{item.product}</span>
                <span className="ml-2 text-[#C62828]">{item.stock} unidad(es)</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <div className="flex justify-between mb-4">
            <h2 className="text-xl font-bold">Últimos clientes</h2>
            <button onClick={() => setActive("Clientes")} className="text-sm font-semibold text-[#D4AF37]">Ver todos</button>
          </div>
          <DataTable
            headers={["Cliente", "Teléfono", "Estado"]}
            rows={db.clients.slice(-4).reverse().map((c) => [c.name, c.phone, <Badge key={c.id} text={c.status} />])}
          />
        </Card>
        <Card>
          <div className="flex justify-between mb-4">
            <h2 className="text-xl font-bold">Próximas citas</h2>
            <button onClick={() => setActive("Citas")} className="text-sm font-semibold text-[#D4AF37]">Agenda</button>
          </div>
          <DataTable
            headers={["Fecha/Hora", "Cliente", "Tipo"]}
            rows={db.appointments.slice(-4).reverse().map((a) => [`${a.date} - ${a.time}`, a.name, a.type])}
          />
        </Card>
      </section>
    </>
  );
}

// =====================================================
// CLIENTES
// =====================================================

function ClientsScreen({ db, setDb, showNotice, handleDelete, searchTerm }) {
  // editingId indica qué cliente se está modificando. selectedClient abre su historial.
  const [editingId, setEditingId] = useState(null);
  const [selectedClient, setSelectedClient] = useState(null);
  const editingItem = db.clients.find((item) => item.id === editingId);

  // Filtra por nombre, teléfono o correo usando la barra superior.
  const filteredClients = db.clients.filter((client) => {
    const query = normalizeText(searchTerm);
    return (
      normalizeText(client.name).includes(query) ||
      normalizeText(client.phone).includes(query) ||
      normalizeText(client.email).includes(query)
    );
  });

  // Guarda un cliente nuevo o actualiza el que se encuentra en edición.
  const handleSubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    const name = String(form.get("name") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();

    if (name.length < 3) return showNotice("error", "Escribe el nombre completo del cliente.");
    if (!/^[\d\s()+-]+$/.test(phone)) return showNotice("error", "El teléfono no debe contener letras.");
    if (phoneDigits(phone).length < 10 || phoneDigits(phone).length > 15) {
      return showNotice("error", "El teléfono debe contener entre 10 y 15 números.");
    }
    if (!isValidEmail(email)) return showNotice("error", "Escribe un correo electrónico válido.");

    const clientData = {
      name,
      phone,
      email,
      last: editingId ? editingItem.last : "Sin receta",
      status: editingId ? editingItem.status : "Nuevo",
    };

    try {
      if (editingId) {
        await updateDoc(doc(firestoreDb, "clients", editingId), clientData);
        setDb((prev) => ({
          ...prev,
          clients: prev.clients.map((client) =>
            client.id === editingId ? { ...client, ...clientData } : client
          ),
        }));
        showNotice("success", "Cliente actualizado.");
        setEditingId(null);
      } else {
        const docRef = await addDoc(collection(firestoreDb, "clients"), clientData);
        setDb((prev) => ({
          ...prev,
          clients: [...prev.clients, { id: docRef.id, ...clientData }],
        }));
        showNotice("success", "Cliente guardado.");
        event.target.reset();
      }
    } catch (error) {
      console.error(error);
      showNotice("error", "Error al guardar el cliente.");
    }
  };

  return (
    <>
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2">
          <Card>
            <h2 className="text-xl font-bold mb-4">Lista de clientes</h2>
            <DataTable
              headers={["Cliente", "Teléfono", "Correo", "Estado", "Acciones"]}
              rows={filteredClients.map((client) => [
                client.name,
                client.phone,
                client.email,
                <Badge key={`status-${client.id}`} text={client.status} />,
                <Actions
                  key={`action-${client.id}`}
                  onView={() => setSelectedClient(client)}
                  onEdit={() => setEditingId(client.id)}
                  onDelete={() => handleDelete("clients", client.id)}
                />,
              ])}
            />
          </Card>
        </div>
        <Card>
          <h2 className="text-xl font-bold mb-4">{editingId ? "Editar cliente" : "Registrar cliente"}</h2>
          <form key={editingId || "new"} onSubmit={handleSubmit}>
            <FormGrid>
              <Input name="name" label="Nombre completo" placeholder="Ej. Ricardo García Jiménez" defaultValue={editingItem?.name} minLength={3} />
              <Input name="phone" label="Teléfono" placeholder="449 123 4567" defaultValue={editingItem?.phone} inputMode="tel" />
              <Input name="email" label="Correo" placeholder="cliente@correo.com" type="email" defaultValue={editingItem?.email} />
            </FormGrid>
            <div className="mt-6 flex gap-3">
              {editingId && <button type="button" onClick={() => setEditingId(null)} className="w-full rounded-xl bg-zinc-200 py-2.5 text-sm font-semibold text-[#0B0B0B]">Cancelar</button>}
              <button type="submit" className="w-full rounded-xl bg-[#D4AF37] py-2.5 text-sm font-semibold text-[#0B0B0B]">{editingId ? "Actualizar" : "Guardar"}</button>
            </div>
          </form>
        </Card>
      </div>

      {selectedClient && (
        <ClientHistoryModal client={selectedClient} db={db} onClose={() => setSelectedClient(null)} />
      )}
    </>
  );
}

// =====================================================
// INVENTARIO
// =====================================================

function InventoryScreen({ db, setDb, showNotice, handleDelete, searchTerm }) {
  const [editingId, setEditingId] = useState(null);
  const editingItem = db.inventory.find((item) => item.id === editingId);

  // Permite buscar productos por nombre o categoría.
  const filteredInventory = db.inventory.filter((item) => {
    const query = normalizeText(searchTerm);
    return normalizeText(item.product).includes(query) || normalizeText(item.category).includes(query);
  });

  // Valida los datos y guarda los cambios del inventario en Firestore.
  const handleSubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    const product = String(form.get("product") ?? "").trim();
    const category = String(form.get("category") ?? "").trim();
    const stock = Number(form.get("stock"));
    const price = Number(form.get("price"));

    if (product.length < 2) return showNotice("error", "Escribe el nombre del producto.");
    if (category.length < 2) return showNotice("error", "Escribe una categoría válida.");
    if (!Number.isInteger(stock) || stock < 0) return showNotice("error", "El stock debe ser un número entero mayor o igual a cero.");
    if (!Number.isFinite(price) || price <= 0) return showNotice("error", "El precio debe ser mayor a cero.");

    const itemData = { product, category, stock, price, status: getStockStatus(stock) };

    try {
      if (editingId) {
        await updateDoc(doc(firestoreDb, "inventory", editingId), itemData);
        setDb((prev) => ({
          ...prev,
          inventory: prev.inventory.map((item) => item.id === editingId ? { ...item, ...itemData } : item),
        }));
        showNotice("success", "Producto actualizado.");
        setEditingId(null);
      } else {
        const docRef = await addDoc(collection(firestoreDb, "inventory"), itemData);
        setDb((prev) => ({
          ...prev,
          inventory: [...prev.inventory, { id: docRef.id, ...itemData }],
        }));
        showNotice("success", "Producto guardado.");
        event.target.reset();
      }
    } catch (error) {
      console.error(error);
      showNotice("error", "Error al guardar el producto.");
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <div className="xl:col-span-2">
        <Card>
          <h2 className="text-xl font-bold mb-4">Inventario</h2>
          <DataTable
            headers={["Producto", "Categoría", "Stock", "Precio", "Estado", "Acciones"]}
            rows={filteredInventory.map((item) => [
              item.product,
              item.category,
              item.stock,
              formatCurrency(item.price),
              Number(item.stock) <= LOW_STOCK_LIMIT
                ? <span key={item.id} className="text-[#C62828] font-semibold text-xs flex items-center gap-1"><AlertTriangle size={14} /> {getStockStatus(item.stock)}</span>
                : <Badge key={item.id} text={getStockStatus(item.stock)} />,
              <Actions key={`action-${item.id}`} onEdit={() => setEditingId(item.id)} onDelete={() => handleDelete("inventory", item.id)} />,
            ])}
          />
        </Card>
      </div>
      <Card>
        <h2 className="text-xl font-bold mb-4">{editingId ? "Editar producto" : "Nuevo producto"}</h2>
        <form key={editingId || "new"} onSubmit={handleSubmit}>
          <FormGrid>
            <Input name="product" label="Nombre del producto" placeholder="Ej. Armazón clásico negro" defaultValue={editingItem?.product} />
            <Input name="category" label="Categoría" placeholder="Ej. Armazón" defaultValue={editingItem?.category} />
            <Input name="stock" label="Stock" type="number" min="0" step="1" defaultValue={editingItem?.stock} />
            <Input name="price" label="Precio unitario ($)" type="number" min="0.01" step="0.01" defaultValue={editingItem?.price} />
          </FormGrid>
          <div className="mt-6 flex gap-3">
            {editingId && <button type="button" onClick={() => setEditingId(null)} className="w-full rounded-xl bg-zinc-200 py-2.5 text-sm font-semibold text-[#0B0B0B]">Cancelar</button>}
            <button type="submit" className="w-full rounded-xl bg-[#D4AF37] py-2.5 text-sm font-semibold text-[#0B0B0B]">{editingId ? "Actualizar" : "Agregar"}</button>
          </div>
        </form>
      </Card>
    </div>
  );
}

// =====================================================
// CATÁLOGO DE LENTES
// =====================================================

// El catálogo usa la misma colección que Inventario, pero presenta los productos como tarjetas.
function CatalogScreen({ db, setDb, showNotice, handleDelete, searchTerm }) {
  const [editingId, setEditingId] = useState(null);
  const editingItem = db.inventory.find((item) => item.id === editingId);

  const filteredInventory = db.inventory.filter((item) => {
    const query = normalizeText(searchTerm);
    return normalizeText(item.product).includes(query) || normalizeText(item.category).includes(query);
  });

  const handleSubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    const product = String(form.get("product") ?? "").trim();
    const category = String(form.get("category") ?? "").trim();
    const stock = Number(form.get("stock"));
    const price = Number(form.get("price"));

    if (product.length < 2 || category.length < 2) return showNotice("error", "Completa correctamente el nombre y la categoría.");
    if (!Number.isInteger(stock) || stock < 0) return showNotice("error", "El stock debe ser un número entero mayor o igual a cero.");
    if (!Number.isFinite(price) || price <= 0) return showNotice("error", "El precio debe ser mayor a cero.");

    const itemData = { product, category, stock, price, status: getStockStatus(stock) };

    try {
      if (editingId) {
        await updateDoc(doc(firestoreDb, "inventory", editingId), itemData);
        setDb((prev) => ({
          ...prev,
          inventory: prev.inventory.map((item) => item.id === editingId ? { ...item, ...itemData } : item),
        }));
        showNotice("success", "Producto actualizado.");
        setEditingId(null);
      } else {
        const docRef = await addDoc(collection(firestoreDb, "inventory"), itemData);
        setDb((prev) => ({
          ...prev,
          inventory: [...prev.inventory, { id: docRef.id, ...itemData }],
        }));
        showNotice("success", "Producto agregado.");
        event.target.reset();
      }
    } catch (error) {
      console.error(error);
      showNotice("error", "Error al guardar el producto.");
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <div className="xl:col-span-2">
        <h2 className="text-xl font-bold mb-5">Catálogo disponible ({filteredInventory.length} productos)</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredInventory.map((item) => (
            <div key={item.id} className="rounded-2xl border border-zinc-200 bg-white overflow-hidden shadow-sm flex flex-col">
              <div className="h-32 bg-[#0B0B0B] flex items-center justify-center relative group">
                {normalizeText(item.category) === "lente" ? <Eye size={48} className="text-[#D4AF37]" /> : <Glasses size={48} className="text-[#D4AF37]" />}
                <div className="absolute top-3 right-3 flex gap-2">
                  <button onClick={() => setEditingId(item.id)} className="p-2 bg-white/10 hover:bg-[#D4AF37] rounded-lg text-white" title="Editar"><Edit size={16} /></button>
                  <button onClick={() => handleDelete("inventory", item.id)} className="p-2 bg-white/10 hover:bg-red-500 rounded-lg text-white" title="Eliminar"><Trash2 size={16} /></button>
                </div>
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="text-md font-bold">{item.product}</h3>
                  <p className="text-xs text-[#555555] mt-1">{item.category} • Stock: {item.stock}</p>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <span className="font-bold">{formatCurrency(item.price)}</span>
                  <Badge text={getStockStatus(item.stock)} />
                </div>
              </div>
            </div>
          ))}
          {filteredInventory.length === 0 && <p className="text-sm text-zinc-500">No hay productos que coincidan con la búsqueda.</p>}
        </div>
      </div>
      <div>
        <Card>
          <h2 className="text-xl font-bold mb-4">{editingId ? "Editar lente/producto" : "Agregar al catálogo"}</h2>
          <form key={editingId || "new"} onSubmit={handleSubmit}>
            <FormGrid>
              <Input name="product" label="Nombre del producto" placeholder="Ej. Lente antirreflejante" defaultValue={editingItem?.product} />
              <Input name="category" label="Categoría" placeholder="Ej. Lente" defaultValue={editingItem?.category || "Lente"} />
              <Input name="stock" label="Cantidad en stock" type="number" min="0" step="1" defaultValue={editingItem?.stock} />
              <Input name="price" label="Precio de venta ($)" type="number" min="0.01" step="0.01" defaultValue={editingItem?.price} />
            </FormGrid>
            <div className="mt-6 flex gap-3">
              {editingId && <button type="button" onClick={() => setEditingId(null)} className="w-full rounded-xl bg-zinc-200 py-2.5 text-sm font-semibold text-[#0B0B0B]">Cancelar</button>}
              <button type="submit" className="w-full rounded-xl bg-[#D4AF37] py-2.5 text-sm font-semibold text-[#0B0B0B]">{editingId ? "Actualizar" : "Guardar"}</button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}


// =====================================================
// VENTAS Y DESCUENTO AUTOMÁTICO DE INVENTARIO
// =====================================================

function SalesScreen({ db, setDb, showNotice, handleDelete, searchTerm }) {
  const [editingId, setEditingId] = useState(null);
  const editingItem = db.sales.find((item) => item.id === editingId);

  const filteredSales = db.sales.filter((sale) => {
    const query = normalizeText(searchTerm);
    return normalizeText(sale.client).includes(query) || normalizeText(sale.product).includes(query);
  });

  const handleSubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    const client = String(form.get("client") ?? "").trim();
    const date = String(form.get("date") ?? "");
    const total = Number(form.get("total"));
    const status = String(form.get("status") ?? "Pagado");

    if (client.length < 3) return showNotice("error", "Escribe el nombre completo del cliente.");
    if (!date) return showNotice("error", "Selecciona la fecha de la venta.");
    if (!Number.isFinite(total) || total <= 0) return showNotice("error", "El total de la venta debe ser mayor a cero.");

    // Al editar una venta anterior solo se cambian sus datos generales.
    if (editingId) {
      const saleData = {
        client,
        date,
        total,
        status,
        product: editingItem.product,
        productId: editingItem.productId ?? "",
        quantity: Number(editingItem.quantity) || 1,
        folio: editingItem.folio,
      };

      try {
        await updateDoc(doc(firestoreDb, "sales", editingId), saleData);
        setDb((prev) => ({
          ...prev,
          sales: prev.sales.map((sale) => sale.id === editingId ? { ...sale, ...saleData } : sale),
        }));
        showNotice("success", "Venta actualizada sin volver a descontar inventario.");
        setEditingId(null);
      } catch (error) {
        console.error(error);
        showNotice("error", "Error al actualizar la venta.");
      }
      return;
    }

    // Para una venta nueva se selecciona un producto y se valida la cantidad disponible.
    const productId = String(form.get("productId") ?? "");
    const quantity = Number(form.get("quantity"));
    const selectedItem = db.inventory.find((item) => item.id === productId);

    if (!selectedItem) return showNotice("error", "Selecciona un producto del inventario.");
    if (!Number.isInteger(quantity) || quantity <= 0) return showNotice("error", "La cantidad debe ser un número entero mayor a cero.");
    if (quantity > Number(selectedItem.stock)) {
      return showNotice("error", `Stock insuficiente. Solo hay ${selectedItem.stock} unidad(es).`);
    }

    const newStock = Number(selectedItem.stock) - quantity;
    const saleData = {
      client,
      product: selectedItem.product,
      productId: selectedItem.id,
      quantity,
      date,
      total,
      status,
      folio: getNextSaleFolio(db.sales),
    };

    try {
      // El lote guarda la venta y descuenta el inventario como una sola operación.
      const saleRef = doc(collection(firestoreDb, "sales"));
      const batch = writeBatch(firestoreDb);
      batch.set(saleRef, saleData);
      batch.update(doc(firestoreDb, "inventory", selectedItem.id), {
        stock: newStock,
        status: getStockStatus(newStock),
      });
      await batch.commit();

      setDb((prev) => ({
        ...prev,
        sales: [...prev.sales, { id: saleRef.id, ...saleData }],
        inventory: prev.inventory.map((item) =>
          item.id === selectedItem.id
            ? { ...item, stock: newStock, status: getStockStatus(newStock) }
            : item
        ),
      }));
      showNotice("success", "Venta registrada y stock descontado correctamente.");
      event.target.reset();
    } catch (error) {
      console.error(error);
      showNotice("error", "Error guardando la venta.");
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <div className="xl:col-span-2">
        <Card>
          <h2 className="text-xl font-bold mb-4">Historial de ventas</h2>
          <DataTable
            headers={["Folio", "Fecha", "Cliente", "Producto", "Cantidad", "Total", "Estado", "Acciones"]}
            rows={filteredSales.map((sale) => [
              sale.folio,
              sale.date,
              sale.client,
              sale.product,
              sale.quantity ?? 1,
              formatCurrency(sale.total),
              <Badge key={sale.id} text={sale.status} />,
              <Actions key={`action-${sale.id}`} onEdit={() => setEditingId(sale.id)} onDelete={() => handleDelete("sales", sale.id)} />,
            ])}
          />
        </Card>
      </div>
      <Card>
        <h2 className="text-xl font-bold mb-4">{editingId ? "Editar venta" : "Registrar venta"}</h2>
        <form key={editingId || "new"} onSubmit={handleSubmit}>
          <FormGrid>
            <Input name="client" label="Cliente" placeholder="Nombre del cliente" defaultValue={editingItem?.client} />

            {editingId ? (
              <>
                <Input name="productName" label="Producto vendido" defaultValue={editingItem?.product} readOnly />
                <Input name="quantityView" label="Cantidad vendida" type="number" defaultValue={editingItem?.quantity ?? 1} readOnly />
              </>
            ) : (
              <>
                <label className="block">
                  <span className="text-xs font-semibold text-[#555555]">Producto del inventario <span className="text-[#C62828]">*</span></span>
                  <select name="productId" required className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-[#D4AF37]">
                    <option value="">Selecciona un producto...</option>
                    {db.inventory.map((item) => (
                      <option key={item.id} value={item.id} disabled={Number(item.stock) <= 0}>
                        {item.product} - {formatCurrency(item.price)} (Disponibles: {item.stock})
                      </option>
                    ))}
                  </select>
                </label>
                <Input name="quantity" label="Cantidad" type="number" min="1" step="1" defaultValue="1" />
              </>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Input name="date" label="Fecha" type="date" defaultValue={editingItem?.date} />
              <Input name="total" label="Total a cobrar" type="number" min="0.01" step="0.01" defaultValue={editingItem?.total} />
            </div>
            <label className="block">
              <span className="text-xs font-semibold text-[#555555]">Estado de la venta</span>
              <select name="status" defaultValue={editingItem?.status || "Pagado"} className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-[#D4AF37]">
                <option value="Pagado">Pagado completo</option>
                <option value="Anticipo">Dejó anticipo</option>
                <option value="Pendiente">Pendiente de pago</option>
              </select>
            </label>
          </FormGrid>
          <div className="mt-6 flex gap-3">
            {editingId && <button type="button" onClick={() => setEditingId(null)} className="w-full rounded-xl bg-zinc-200 py-2.5 text-sm font-semibold text-[#0B0B0B]">Cancelar</button>}
            <button type="submit" className="w-full rounded-xl bg-[#D4AF37] py-2.5 text-sm font-semibold text-[#0B0B0B]">{editingId ? "Actualizar datos" : "Procesar y descontar stock"}</button>
          </div>
        </form>
      </Card>
    </div>
  );
}

// =====================================================
// CITAS
// =====================================================

function AppointmentsScreen({ db, setDb, showNotice, handleDelete, searchTerm }) {
  const [editingId, setEditingId] = useState(null);
  const editingItem = db.appointments.find(item => item.id === editingId);

  const filteredAppts = db.appointments.filter((appointment) =>
    normalizeText(appointment.name).includes(normalizeText(searchTerm))
  );

  // Reúne los datos del formulario para registrar o actualizar una cita.
  const handleSubmit = async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const appData = {
      date: String(form.get("date") ?? ""),
      time: String(form.get("time") ?? ""),
      name: String(form.get("client") ?? "").trim(),
      type: String(form.get("type") ?? "Examen visual"),
      status: String(form.get("status") ?? "Agendada"),
    };

    if (appData.name.length < 3) return showNotice("error", "Escribe el nombre completo del cliente.");
    if (!appData.date || !appData.time) return showNotice("error", "Selecciona la fecha y la hora de la cita.");
    if (!editingId && appData.date < new Date().toISOString().slice(0, 10)) {
      return showNotice("error", "No puedes agendar una cita en una fecha pasada.");
    }

    try {
      if (editingId) {
        await updateDoc(doc(firestoreDb, "appointments", editingId), appData);
        setDb(prev => ({ ...prev, appointments: prev.appointments.map(a => a.id === editingId ? { ...a, ...appData } : a) }));
        showNotice("success", "Cita actualizada.");
        setEditingId(null);
      } else {
        const docRef = await addDoc(collection(firestoreDb, "appointments"), appData);
        setDb(prev => ({ ...prev, appointments: [...prev.appointments, { id: docRef.id, ...appData }] }));
        showNotice("success", "Cita programada.");
      }
    } catch { showNotice("error", "Error al guardar cita."); }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <div className="xl:col-span-2">
        <Card>
          <h2 className="text-xl font-bold mb-4">Agenda de citas</h2>
          <DataTable
            headers={["Fecha", "Hora", "Cliente", "Motivo", "Estado", "Acciones"]}
            rows={filteredAppts.map((a) => [
              a.date, a.time, a.name, a.type, <Badge key={a.id} text={a.status} />,
              <Actions key={`action-${a.id}`} onEdit={() => setEditingId(a.id)} onDelete={() => handleDelete('appointments', a.id)} />
            ])}
          />
        </Card>
      </div>
      <Card>
        <h2 className="text-xl font-bold mb-4">{editingId ? "Editar cita" : "Agendar cita"}</h2>
        <form key={editingId || 'new'} onSubmit={handleSubmit}>
          <FormGrid>
            <Input name="client" label="Cliente" placeholder="Nombre del cliente" defaultValue={editingItem?.name} />
            <div className="grid grid-cols-2 gap-3">
              <Input name="date" label="Fecha" type="date" defaultValue={editingItem?.date} />
              <Input name="time" label="Hora" type="time" defaultValue={editingItem?.time} />
            </div>
            <label className="block">
              <span className="text-xs font-semibold text-[#555555]">Motivo</span>
              <select name="type" defaultValue={editingItem?.type || "Examen visual"} className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-[#D4AF37]">
                <option value="Examen visual">Examen visual</option>
                <option value="Entrega de lentes">Entrega de lentes</option>
                <option value="Ajuste/Reparación">Ajuste o reparación</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[#555555]">Estado</span>
              <select name="status" defaultValue={editingItem?.status || "Agendada"} className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-[#D4AF37]">
                <option value="Agendada">Agendada</option>
                <option value="Completada">Completada</option>
                <option value="Cancelada">Cancelada</option>
              </select>
            </label>
          </FormGrid>
          <div className="mt-6 flex gap-3">
            {editingId && <button type="button" onClick={() => setEditingId(null)} className="w-full rounded-xl bg-zinc-200 py-2.5 text-sm font-semibold text-[#0B0B0B]">Cancelar</button>}
            <button type="submit" className="w-full rounded-xl bg-[#D4AF37] py-2.5 text-sm font-semibold text-[#0B0B0B]">{editingId ? "Actualizar" : "Guardar"}</button>
          </div>
        </form>
      </Card>
    </div>
  );
}

// =====================================================
// RECETAS VISUALES
// =====================================================

function RecipesScreen({ db, setDb, showNotice, handleDelete, searchTerm }) {
  const [editingId, setEditingId] = useState(null);
  const editingItem = db.recipes.find(item => item.id === editingId);

  const filteredRecipes = db.recipes.filter((recipe) =>
    normalizeText(recipe.client).includes(normalizeText(searchTerm))
  );

  // Guarda la graduación de ambos ojos y las observaciones de la receta.
  const handleSubmit = async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const recipeData = {
      client: String(form.get("client") ?? "").trim(),
      date: String(form.get("date") ?? ""),
      od: String(form.get("od") ?? "").trim(),
      oi: String(form.get("oi") ?? "").trim(),
      notes: String(form.get("notes") ?? "").trim(),
    };

    if (recipeData.client.length < 3) return showNotice("error", "Escribe el nombre completo del cliente.");
    if (!recipeData.date) return showNotice("error", "Selecciona la fecha de la receta.");
    if (!recipeData.od || !recipeData.oi) return showNotice("error", "Completa la graduación de ambos ojos.");

    try {
      if (editingId) {
        await updateDoc(doc(firestoreDb, "recipes", editingId), recipeData);
        setDb(prev => ({ ...prev, recipes: prev.recipes.map(r => r.id === editingId ? { ...r, ...recipeData } : r) }));
        showNotice("success", "Receta visual actualizada.");
        setEditingId(null);
      } else {
        const docRef = await addDoc(collection(firestoreDb, "recipes"), recipeData);
        setDb(prev => ({ ...prev, recipes: [...prev.recipes, { id: docRef.id, ...recipeData }] }));
        showNotice("success", "Receta guardada.");
      }
    } catch { showNotice("error", "Error al guardar."); }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <div className="xl:col-span-2">
        <Card>
          <h2 className="text-xl font-bold mb-4">Historial de recetas</h2>
          <DataTable
            headers={["Fecha", "Cliente", "OD", "OI", "Acciones"]}
            rows={filteredRecipes.map((r) => [
              r.date, r.client, r.od, r.oi,
              <Actions key={`action-${r.id}`} onEdit={() => setEditingId(r.id)} onDelete={() => handleDelete('recipes', r.id)} />
            ])}
          />
        </Card>
      </div>
      <Card>
        <h2 className="text-xl font-bold mb-4">{editingId ? "Editar receta" : "Nueva receta"}</h2>
        <form key={editingId || 'new'} onSubmit={handleSubmit}>
          <FormGrid>
            <Input name="client" label="Nombre del cliente" defaultValue={editingItem?.client} />
            <Input name="date" label="Fecha" type="date" defaultValue={editingItem?.date} />
            <div className="grid grid-cols-2 gap-3">
              <Input name="od" label="Ojo Derecho (OD)" defaultValue={editingItem?.od} />
              <Input name="oi" label="Ojo Izquierdo (OI)" defaultValue={editingItem?.oi} />
            </div>
            <label className="block">
              <span className="text-xs font-semibold text-[#555555]">Observaciones</span>
              <textarea name="notes" defaultValue={editingItem?.notes} className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-[#D4AF37]" rows="2"></textarea>
            </label>
          </FormGrid>
          <div className="mt-6 flex gap-3">
            {editingId && <button type="button" onClick={() => setEditingId(null)} className="w-full rounded-xl bg-zinc-200 py-2.5 text-sm font-semibold text-[#0B0B0B]">Cancelar</button>}
            <button type="submit" className="w-full rounded-xl bg-[#D4AF37] py-2.5 text-sm font-semibold text-[#0B0B0B]">{editingId ? "Actualizar" : "Guardar"}</button>
          </div>
        </form>
      </Card>
    </div>
  );
}

// =====================================================
// PAGOS
// =====================================================

function PaymentsScreen({ db, setDb, showNotice, handleDelete, searchTerm }) {
  const [editingId, setEditingId] = useState(null);
  const editingItem = db.payments.find(item => item.id === editingId);

  const filteredPayments = db.payments.filter((payment) => {
    const query = normalizeText(searchTerm);
    return normalizeText(payment.client).includes(query) || normalizeText(payment.concept).includes(query);
  });

  // Registra el monto, concepto y método de pago elegido.
  const handleSubmit = async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const payData = {
      client: String(form.get("client") ?? "").trim(),
      concept: String(form.get("concept") ?? "").trim(),
      amount: Number(form.get("amount")),
      method: String(form.get("method") ?? "Efectivo"),
      status: "Completado",
    };

    if (payData.client.length < 3) return showNotice("error", "Escribe el nombre completo del cliente.");
    if (payData.concept.length < 3) return showNotice("error", "Escribe el concepto del pago.");
    if (!Number.isFinite(payData.amount) || payData.amount <= 0) return showNotice("error", "El monto debe ser mayor a cero.");

    try {
      if (editingId) {
        await updateDoc(doc(firestoreDb, "payments", editingId), payData);
        setDb(prev => ({ ...prev, payments: prev.payments.map(p => p.id === editingId ? { ...p, ...payData } : p) }));
        showNotice("success", "Pago actualizado.");
        setEditingId(null);
      } else {
        const docRef = await addDoc(collection(firestoreDb, "payments"), payData);
        setDb(prev => ({ ...prev, payments: [...prev.payments, { id: docRef.id, ...payData }] }));
        showNotice("success", "Pago registrado.");
      }
    } catch { showNotice("error", "Error al procesar pago."); }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <div className="xl:col-span-2">
        <Card>
          <h2 className="text-xl font-bold mb-4">Registro de pagos</h2>
          <DataTable
            headers={["Cliente", "Concepto", "Monto", "Método", "Estado", "Acciones"]}
            rows={filteredPayments.map((p) => [
              p.client, p.concept, formatCurrency(p.amount), p.method, <Badge key={p.id} text={p.status} />,
              <Actions key={`action-${p.id}`} onEdit={() => setEditingId(p.id)} onDelete={() => handleDelete('payments', p.id)} />
            ])}
          />
        </Card>
      </div>
      <Card>
        <h2 className="text-xl font-bold mb-4">{editingId ? "Editar cobro" : "Nuevo cobro"}</h2>
        <form key={editingId || 'new'} onSubmit={handleSubmit}>
          <FormGrid>
            <Input name="client" label="Cliente" defaultValue={editingItem?.client} />
            <Input name="concept" label="Concepto" defaultValue={editingItem?.concept} />
            <Input name="amount" label="Monto recibido ($)" type="number" min="0.01" step="0.01" defaultValue={editingItem?.amount} />
            <label className="block">
              <span className="text-xs font-semibold text-[#555555]">Método de pago</span>
              <select name="method" defaultValue={editingItem?.method || "Efectivo"} className="mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-[#D4AF37]">
                <option value="Efectivo">Efectivo</option>
                <option value="Tarjeta">Tarjeta de Crédito/Débito</option>
                <option value="Transferencia">Transferencia / SPEI</option>
              </select>
            </label>
          </FormGrid>
          <div className="mt-6 flex gap-3">
            {editingId && <button type="button" onClick={() => setEditingId(null)} className="w-full rounded-xl bg-zinc-200 py-2.5 text-sm font-semibold text-[#0B0B0B]">Cancelar</button>}
            <button type="submit" className="w-full rounded-xl bg-[#D4AF37] py-2.5 text-sm font-semibold text-[#0B0B0B]">{editingId ? "Actualizar" : "Registrar"}</button>
          </div>
        </form>
      </Card>
    </div>
  );
}

// =====================================================
// REPORTES
// =====================================================

function ReportsScreen({ db, showNotice }) {
  const totalSales = db.sales.reduce((sum, sale) => sum + (Number(sale.total) || 0), 0);
  const lowStockCount = db.inventory.filter((item) => Number(item.stock) <= LOW_STOCK_LIMIT).length;

  // Abre el reporte en otra ventana y manda llamar la impresión del navegador.
  const handlePrintReport = () => {
    const reportWindow = window.open("", "_blank", "width=1000,height=800");
    if (!reportWindow) {
      showNotice("error", "El navegador bloqueó la ventana del reporte. Permite las ventanas emergentes.");
      return;
    }

    reportWindow.document.write(buildPrintableReport(db));
    reportWindow.document.close();
    reportWindow.focus();
    setTimeout(() => reportWindow.print(), 300);
    showNotice("success", "Reporte generado. Puedes imprimirlo o guardarlo como PDF.");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold">Métricas del Sistema</h2>
          <p className="text-sm text-zinc-500">El navegador permite guardar esta vista como archivo PDF.</p>
        </div>
        <button onClick={handlePrintReport} className="flex items-center justify-center gap-2 rounded-xl bg-[#0B0B0B] text-white px-4 py-2 text-sm font-semibold">
          <Download size={16} /> Imprimir / guardar PDF
        </button>
      </div>
      <section className="grid grid-cols-1 md:grid-cols-5 gap-4">
        <StatCard icon={Users} title="Total Clientes" value={db.clients.length} subtitle="En base de datos" />
        <StatCard icon={ShoppingCart} title="Ventas Totales" value={db.sales.length} subtitle="Operaciones históricas" />
        <StatCard icon={DollarSign} title="Importe vendido" value={formatCurrency(totalSales)} subtitle="Suma de ventas" />
        <StatCard icon={Eye} title="Recetas Emitidas" value={db.recipes.length} subtitle="Documentos registrados" />
        <StatCard icon={AlertTriangle} title="Bajo stock" value={lowStockCount} subtitle="Productos por revisar" />
      </section>
      <Card>
        <h2 className="text-xl font-bold mb-4">Resumen operativo</h2>
        <p className="text-zinc-600 text-sm">
          El reporte incluye métricas generales, inventario y ventas. Al presionar el botón se abre la ventana de impresión; desde ahí se puede elegir la opción “Guardar como PDF”.
        </p>
      </Card>
    </div>
  );
}

// =====================================================
// CONFIGURACIÓN
// =====================================================

// Los datos generales se guardan en el documento settings/general.
function SettingsScreen({ showNotice }) {
  const [settings, setSettings] = useState({
    shopName: "BLAKVS Óptica",
    shopPhone: "",
    shopAddress: "",
    adminName: "Administrador",
    adminEmail: auth.currentUser?.email || "",
  });
  const [loading, setLoading] = useState(true);
  const [savingSection, setSavingSection] = useState("");

  // Carga la configuración al entrar en la pantalla.
  useEffect(() => {
    // Evita actualizar el estado si el usuario cambia de pantalla antes de terminar la consulta.
    let activeRequest = true;

    const loadSettings = async () => {
      try {
        const settingsRef = doc(firestoreDb, "settings", "general");
        const settingsSnapshot = await getDoc(settingsRef);
        const savedSettings = settingsSnapshot.exists() ? settingsSnapshot.data() : {};
        const currentSettings = {
          shopName: savedSettings.shopName || "BLAKVS Óptica",
          shopPhone: savedSettings.shopPhone || "",
          shopAddress: savedSettings.shopAddress || "",
          adminName: savedSettings.adminName || "Administrador",
          adminEmail: savedSettings.adminEmail || auth.currentUser?.email || "",
        };

        if (activeRequest) setSettings(currentSettings);

        // Si todavía no existe el documento, se crea con valores iniciales.
        if (!settingsSnapshot.exists()) {
          await setDoc(settingsRef, currentSettings);
        }
      } catch (error) {
        console.error("Error al cargar la configuración:", error);
        if (activeRequest) showNotice("error", "No se pudo cargar la configuración.");
      } finally {
        if (activeRequest) setLoading(false);
      }
    };

    loadSettings();

    return () => {
      activeRequest = false;
    };
  }, [showNotice]);

  // Actualiza en pantalla el campo que el administrador está escribiendo.
  const handleChange = (event) => {
    const { name, value } = event.target;
    setSettings((current) => ({ ...current, [name]: value }));
  };

  // Guarda el nombre, teléfono y dirección de la óptica.
  const handleSaveShop = async (event) => {
    event.preventDefault();

    const shopName = settings.shopName.trim();
    const shopPhone = settings.shopPhone.trim();
    const shopAddress = settings.shopAddress.trim();

    if (shopName.length < 3) {
      showNotice("error", "Escribe el nombre de la óptica.");
      return;
    }

    if (shopPhone && phoneDigits(shopPhone).length < 7) {
      showNotice("error", "Escribe un teléfono válido.");
      return;
    }

    try {
      setSavingSection("shop");
      // merge conserva los datos del perfil que ya estaban en el mismo documento.
      await setDoc(
        doc(firestoreDb, "settings", "general"),
        { shopName, shopPhone, shopAddress },
        { merge: true }
      );
      setSettings((current) => ({ ...current, shopName, shopPhone, shopAddress }));
      showNotice("success", "Datos de la sucursal actualizados.");
    } catch (error) {
      console.error("Error al guardar la sucursal:", error);
      showNotice("error", "No se pudieron guardar los datos de la sucursal.");
    } finally {
      setSavingSection("");
    }
  };

  // Guarda el nombre y el correo de contacto del administrador.
  const handleSaveProfile = async (event) => {
    event.preventDefault();

    const adminName = settings.adminName.trim();
    const adminEmail = settings.adminEmail.trim();

    if (adminName.length < 3) {
      showNotice("error", "Escribe el nombre del administrador.");
      return;
    }

    if (!isValidEmail(adminEmail)) {
      showNotice("error", "Escribe un correo válido.");
      return;
    }

    try {
      setSavingSection("profile");
      await setDoc(
        doc(firestoreDb, "settings", "general"),
        { adminName, adminEmail },
        { merge: true }
      );
      setSettings((current) => ({ ...current, adminName, adminEmail }));
      showNotice("success", "Perfil del administrador actualizado.");
    } catch (error) {
      console.error("Error al guardar el perfil:", error);
      showNotice("error", "No se pudo guardar el perfil.");
    } finally {
      setSavingSection("");
    }
  };

  // Cambia la contraseña del usuario que tiene la sesión activa.
  const handleChangePassword = async (event) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const currentPassword = String(form.get("oldPass") ?? "");
    const newPassword = String(form.get("newPass") ?? "");
    const confirmPassword = String(form.get("confirmPass") ?? "");

    if (!currentPassword || !newPassword || !confirmPassword) {
      showNotice("error", "Completa todos los campos de contraseña.");
      return;
    }

    if (newPassword.length < 6) {
      showNotice("error", "La nueva contraseña debe tener al menos 6 caracteres.");
      return;
    }

    if (newPassword !== confirmPassword) {
      showNotice("error", "Las contraseñas nuevas no coinciden.");
      return;
    }

    const currentUser = auth.currentUser;
    if (!currentUser?.email) {
      showNotice("error", "No se encontró una sesión válida.");
      return;
    }

    try {
      setSavingSection("password");
      // Firebase pide comprobar la contraseña actual antes de permitir el cambio.
      const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
      await reauthenticateWithCredential(currentUser, credential);
      await updatePassword(currentUser, newPassword);
      formElement.reset();
      showNotice("success", "Contraseña actualizada correctamente.");
    } catch (error) {
      console.error("Error al cambiar la contraseña:", error);
      if (error.code === "auth/invalid-credential" || error.code === "auth/wrong-password") {
        showNotice("error", "La contraseña actual es incorrecta.");
      } else if (error.code === "auth/too-many-requests") {
        showNotice("error", "Se hicieron demasiados intentos. Prueba de nuevo más tarde.");
      } else if (error.code === "auth/network-request-failed") {
        showNotice("error", "No se pudo conectar con Firebase.");
      } else {
        showNotice("error", "No se pudo cambiar la contraseña.");
      }
    } finally {
      setSavingSection("");
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      <Card>
        <Building2 className="text-[#D4AF37] mb-3" size={32} />
        <h2 className="text-xl font-bold mb-4">Datos de la sucursal</h2>
        <form onSubmit={handleSaveShop}>
          <FormGrid>
            <Input
              name="shopName"
              label="Nombre comercial"
              value={settings.shopName}
              onChange={handleChange}
              placeholder="BLAKVS Óptica"
              disabled={loading}
            />
            <Input
              name="shopPhone"
              label="Teléfono"
              value={settings.shopPhone}
              onChange={handleChange}
              placeholder="449 000 0000"
              required={false}
              inputMode="tel"
              disabled={loading}
            />
            <Input
              name="shopAddress"
              label="Dirección"
              value={settings.shopAddress}
              onChange={handleChange}
              placeholder="Centro, Aguascalientes"
              required={false}
              disabled={loading}
            />
          </FormGrid>
          <button
            type="submit"
            disabled={loading || savingSection === "shop"}
            className="mt-5 w-full rounded-xl bg-zinc-100 hover:bg-zinc-200 py-2 text-sm font-semibold text-[#0B0B0B] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {savingSection === "shop" ? "Guardando..." : "Actualizar datos"}
          </button>
        </form>
      </Card>

      <Card>
        <User className="text-[#D4AF37] mb-3" size={32} />
        <h2 className="text-xl font-bold mb-4">Perfil del usuario</h2>
        <form onSubmit={handleSaveProfile}>
          <FormGrid>
            <Input
              name="adminName"
              label="Nombre"
              value={settings.adminName}
              onChange={handleChange}
              placeholder="Administrador"
              disabled={loading}
            />
            <Input
              name="adminEmail"
              label="Correo de contacto"
              value={settings.adminEmail}
              onChange={handleChange}
              placeholder="admin@blakvs.com"
              type="email"
              disabled={loading}
            />
          </FormGrid>
          <p className="mt-3 text-xs text-zinc-500">Este correo es informativo y no cambia el correo de inicio de sesión.</p>
          <button
            type="submit"
            disabled={loading || savingSection === "profile"}
            className="mt-5 w-full rounded-xl bg-zinc-100 hover:bg-zinc-200 py-2 text-sm font-semibold text-[#0B0B0B] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {savingSection === "profile" ? "Guardando..." : "Guardar perfil"}
          </button>
        </form>
      </Card>

      <Card>
        <Lock className="text-[#D4AF37] mb-3" size={32} />
        <h2 className="text-xl font-bold mb-4">Seguridad y acceso</h2>
        <form onSubmit={handleChangePassword}>
          <FormGrid>
            <Input
              name="oldPass"
              label="Contraseña actual"
              type="password"
              autoComplete="current-password"
              disabled={savingSection === "password"}
            />
            <Input
              name="newPass"
              label="Nueva contraseña"
              type="password"
              minLength={6}
              autoComplete="new-password"
              disabled={savingSection === "password"}
            />
            <Input
              name="confirmPass"
              label="Confirmar nueva contraseña"
              type="password"
              minLength={6}
              autoComplete="new-password"
              disabled={savingSection === "password"}
            />
          </FormGrid>
          <button
            type="submit"
            disabled={savingSection === "password"}
            className="mt-5 w-full rounded-xl bg-black text-white hover:bg-zinc-800 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
          >
            {savingSection === "password" ? "Actualizando..." : "Cambiar contraseña"}
          </button>
        </form>
      </Card>
    </div>
  );
}

// =====================================================
// COMPONENTES REUTILIZABLES
// =====================================================

// Relaciona recetas, ventas, citas y pagos mediante el nombre del cliente.
function ClientHistoryModal({ client, db, onClose }) {
  const matchesClient = (name) => normalizeText(name) === normalizeText(client.name);
  const recipes = db.recipes.filter((item) => matchesClient(item.client));
  const sales = db.sales.filter((item) => matchesClient(item.client));
  const appointments = db.appointments.filter((item) => matchesClient(item.name));
  const payments = db.payments.filter((item) => matchesClient(item.client));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <div className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="sticky top-0 flex items-center justify-between border-b border-zinc-200 bg-white p-5">
          <div>
            <h2 className="text-2xl font-bold">Historial de {client.name}</h2>
            <p className="text-sm text-zinc-500">{client.phone} • {client.email}</p>
          </div>
          <button onClick={onClose} className="rounded-xl border border-zinc-200 p-2 hover:bg-zinc-100" title="Cerrar"><X size={20} /></button>
        </div>

        <div className="grid grid-cols-1 gap-5 p-5 lg:grid-cols-2">
          <HistorySection
            title={`Recetas (${recipes.length})`}
            headers={["Fecha", "OD", "OI"]}
            rows={recipes.map((item) => [item.date, item.od, item.oi])}
          />
          <HistorySection
            title={`Citas (${appointments.length})`}
            headers={["Fecha", "Hora", "Motivo", "Estado"]}
            rows={appointments.map((item) => [item.date, item.time, item.type, item.status])}
          />
          <HistorySection
            title={`Ventas (${sales.length})`}
            headers={["Folio", "Producto", "Cantidad", "Total"]}
            rows={sales.map((item) => [item.folio, item.product, item.quantity ?? 1, formatCurrency(item.total)])}
          />
          <HistorySection
            title={`Pagos (${payments.length})`}
            headers={["Concepto", "Método", "Monto"]}
            rows={payments.map((item) => [item.concept, item.method, formatCurrency(item.amount)])}
          />
        </div>
      </div>
    </div>
  );
}

function HistorySection({ title, headers, rows }) {
  return (
    <Card>
      <h3 className="mb-3 font-bold">{title}</h3>
      <DataTable headers={headers} rows={rows} />
    </Card>
  );
}

// Encabezado de cada módulo, barra de búsqueda y botón para cerrar sesión.
function Header({ active, searchTerm, setSearchTerm }) {
  const handleLogout = () => signOut(auth);

  return (
    <header className="flex items-center justify-between gap-4 mb-6">
      <div>
        <h1 className="text-3xl font-bold">{active}</h1>
        <p className="text-[#555555] mt-1 text-sm">Administración general del sistema BLAKVS</p>
      </div>
      <div className="flex items-center gap-3">
        <div className="hidden md:flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2 w-80">
          <Search size={18} className="text-[#555555]" />
          {/* La búsqueda se comparte con la pantalla que está abierta. */}
          <input 
            className="outline-none text-sm w-full" 
            placeholder={`Buscar en ${active}...`} 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <button className="rounded-xl border border-zinc-200 p-3 hover:bg-[#F5F5F5]"><Bell size={19} /></button>
        <button onClick={handleLogout} className="flex items-center gap-2 rounded-xl bg-[#0B0B0B] text-white px-4 py-2 text-sm font-semibold hover:bg-red-600 transition">
          <LogOut size={16} /> Salir
        </button>
      </div>
    </header>
  );
}

// Campo reutilizable para mantener el mismo diseño en todos los formularios.
function Input({
  name,
  label,
  placeholder,
  type = "text",
  required = true,
  defaultValue = "",
  value,
  onChange,
  min,
  max,
  step,
  minLength,
  inputMode,
  autoComplete,
  readOnly = false,
  disabled = false,
}) {
  // Permite usar el campo como controlado o con un valor inicial.
  const valueProps = value === undefined ? { defaultValue } : { value, onChange };

  return (
    <label className="block">
      <span className="text-xs font-semibold text-[#555555]">
        {label} {required && !readOnly && <span className="text-[#C62828]">*</span>}
      </span>
      <input
        {...valueProps}
        name={name}
        type={type}
        required={required && !readOnly}
        min={min}
        max={max}
        step={step}
        minLength={minLength}
        inputMode={inputMode}
        autoComplete={autoComplete}
        readOnly={readOnly}
        disabled={disabled}
        className={`mt-1 w-full rounded-xl border border-zinc-200 px-3 py-2 text-sm outline-none transition ${
          readOnly || disabled
            ? "cursor-not-allowed bg-zinc-100 text-zinc-500"
            : "bg-white focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/30"
        }`}
        placeholder={placeholder}
      />
    </label>
  );
}

// Tarjeta base usada para agrupar formularios, tablas y resúmenes.
function Card({ children }) { return <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">{children}</div>; }
function FormGrid({ children }) { return <div className="grid grid-cols-1 gap-4">{children}</div>; }

function StatCard({ icon: Icon, title, value, subtitle }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="rounded-xl bg-[#D4AF37]/20 p-3 text-[#0B0B0B]"><Icon size={22} /></div>
        <span className="text-xs font-bold text-zinc-400">BLAKVS</span>
      </div>
      <div className="mt-4 text-2xl font-bold">{value}</div>
      <div className="text-sm font-semibold">{title}</div>
      <div className="text-xs text-[#555555] mt-1">{subtitle}</div>
    </div>
  );
}

// Tabla reutilizable que recibe encabezados y filas ya preparadas.
function DataTable({ headers, rows }) {
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-[#0B0B0B] text-white">
          <tr>{headers.map((h, i) => <th key={i} className="text-left p-3 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-zinc-100 hover:bg-zinc-50 transition">
              {row.map((cell, j) => <td key={j} className="p-3">{cell}</td>)}
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={headers.length} className="p-4 text-center text-zinc-500">No hay registros que coincidan con la búsqueda.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function Badge({ text }) { return <span className="rounded-full bg-[#D4AF37]/20 px-3 py-1 text-xs font-semibold text-[#0B0B0B]">{text}</span>; }

// Botones de acciones que aparecen al final de los registros.
function Actions({ onView, onEdit, onDelete }) {
  return (
    <div className="flex items-center gap-2">
      {onView && <button type="button" onClick={onView} className="rounded-lg border border-zinc-200 p-2 hover:bg-amber-50 hover:text-amber-700 transition" title="Ver historial"><ClipboardList size={15} /></button>}
      {onEdit && <button type="button" onClick={onEdit} className="rounded-lg border border-zinc-200 p-2 hover:bg-blue-50 hover:text-blue-600 transition" title="Editar"><Edit size={15} /></button>}
      {onDelete && <button type="button" onClick={onDelete} className="rounded-lg border border-zinc-200 p-2 hover:bg-red-50 hover:text-red-600 transition" title="Eliminar"><Trash2 size={15} /></button>}
    </div>
  );
}

// Muestra mensajes de éxito o error en la parte superior del contenido.
function AlertBanner({ notice }) {
  if (!notice) return null;
  const isError = notice.type === "error";
  return (
    <div className={`mb-5 flex items-center gap-3 rounded-xl border px-4 py-3 text-sm font-semibold ${isError ? "border-red-200 bg-red-50 text-[#C62828]" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>
      {isError ? <XCircle size={18} /> : <CheckCircle size={18} />} {notice.text}
    </div>
  );
}
