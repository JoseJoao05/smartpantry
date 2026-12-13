import React, { useEffect, useRef, useState } from "react";
import { Barcode, ChevronLeft, Plus, Search, Trash2, ShoppingCart } from "lucide-react";
import { BottomNav } from "../components/UI";
import { usePantry } from "../context/PantryContext";
import { UNITS, categoryLabel, daysUntil, isExpiringSoon } from "../services/pantryStorage";
import {
  canDetectBarcodes,
  createBarcodeDetector,
  detectBarcodeFromImage,
  lookupProductByBarcode,
} from "../services/productLookup";

const blank = {
  name: "",
  category: "Dairy",
  quantity: 1,
  unit: "un",
  expiresAt: "",
};

export function expiryLabel(product) {
  const days = daysUntil(product.expiresAt);
  if (days === null) return "Sem validade";
  if (days < 0) return "Expirado";
  if (days === 0) return "Expira hoje";
  if (days === 1) return "Expira amanhã";
  return `Expira em ${days} dias`;
}

function ProductForm({ initial, onSave, onCancel, onDelete }) {
  const { categories, addCategory } = usePantry();
  const [form, setForm] = useState(initial || blank);
  const [errors, setErrors] = useState({});
  const expiryWarning =
    form.expiresAt && daysUntil(form.expiresAt) !== null
      ? daysUntil(form.expiresAt) < 0
        ? `Atenção: esta data já expirou há ${Math.abs(daysUntil(form.expiresAt))} ${Math.abs(daysUntil(form.expiresAt)) === 1 ? "dia" : "dias"}.`
        : daysUntil(form.expiresAt) === 0
          ? "Atenção: este produto expira hoje."
          : null
      : null;
  const [newCategory, setNewCategory] = useState(null);
  const [categoryError, setCategoryError] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [barcode, setBarcode] = useState("");
  const [lookupError, setLookupError] = useState(null);
  const [cameraStatus, setCameraStatus] = useState("idle");
  const [selectedImage, setSelectedImage] = useState("");
  const [barcodeError, setBarcodeError] = useState(null);
  const [serviceError, setServiceError] = useState(null);
  const [looking, setLooking] = useState(false);
  const [autofilled, setAutofilled] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const applyBarcodeRef = useRef(null);

  const lookupIdRef = useRef(0);
  const cameraSupported =
    typeof navigator !== "undefined" &&
    typeof navigator.mediaDevices?.getUserMedia === "function";
  // Nativo no Chrome/Android; no Safari/iOS usa o leitor ZXing (ver productLookup.js).
  const liveDetectionSupported = canDetectBarcodes();

  useEffect(() => {
    setForm(initial || blank);
    setErrors({});
  }, [initial]);

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      lookupIdRef.current += 1; 
    },
    [],
  );

  useEffect(() => {
    if (cameraStatus !== "ready" || !videoRef.current || !streamRef.current)
      return;
    videoRef.current.srcObject = streamRef.current;
    videoRef.current.play().catch((error) => {
      console.warn("SmartPantry: camera preview could not start", error);
    });

    // Leitura automática a partir da câmara, quando o browser o suporta.
    const detector = createBarcodeDetector();
    if (!detector) return;
    let busy = false;
    const timer = setInterval(async () => {
      const video = videoRef.current;
      if (busy || !video || video.readyState < 2) return;
      busy = true;
      try {
        const [result] = await detector.detect(video);
        if (result?.rawValue) {
          clearInterval(timer);
          applyBarcodeRef.current(result.rawValue);
        }
      } catch (error) {
        console.warn("SmartPantry: live barcode detection failed", error);
      } finally {
        busy = false;
      }
    }, 400);
    return () => clearInterval(timer);
  }, [cameraStatus]);

  function patch(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  function submit(e) {
    e.preventDefault();
    const result = onSave(form);
    if (!result.ok) setErrors(result.errors);
  }

  function saveCategory() {
    const result = addCategory(newCategory ?? "");
    if (!result.ok) return setCategoryError(result.error);
    patch("category", result.category);
    setNewCategory(null);
    setCategoryError(null);
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  async function openScanner() {
    setScanning(true);
    setLookupError(null);
    setServiceError(null);
    setBarcodeError(null);
    setSelectedImage("");
    setCameraStatus("requesting");

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraStatus("unavailable");
      return;
    }

    try {
      
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      
      const [track] = stream.getVideoTracks();
      track
        ?.applyConstraints({ advanced: [{ focusMode: "continuous" }] })
        .catch(() => {});
      streamRef.current = stream;
      setCameraStatus("ready");
    } catch (error) {
      setCameraStatus("unavailable");
      console.warn("SmartPantry: camera access is unavailable", error);
    }
  }

  function closeScanner() {
    lookupIdRef.current += 1; 
    setLooking(false);
    stopCamera();
    setScanning(false);
    setCameraStatus("idle");
  }

  async function applyBarcode(code) {
    setLookupError(null);
    setServiceError(null);
    setBarcodeError(null);
    setAutofilled(false);
    const id = ++lookupIdRef.current;
    setLooking(true);
    let product;
    try {
      product = await lookupProductByBarcode(code);
    } catch (error) {
      if (id !== lookupIdRef.current) return;
      setLooking(false);
      console.error("SmartPantry: product lookup service unavailable", error);
      setServiceError(
        "O serviço de consulta está indisponível. Introduz os dados do produto manualmente.",
      );
      return;
    }
    if (id !== lookupIdRef.current) return; 
    setLooking(false);
    if (!product) {
      patch("name", "");
      setLookupError("Produto não encontrado.");
      return;
    }
    setForm((current) => ({ ...current, ...product }));
    setErrors({});
    setBarcode("");
    setAutofilled(true);
    closeScanner();
  }

  applyBarcodeRef.current = applyBarcode;

  function scanBarcode(e) {
    e.preventDefault();
    if (looking) return;
    applyBarcode(barcode);
  }

  async function handleBarcodeImage(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setSelectedImage(file.name);
    setLookupError(null);
    setServiceError(null);
    const code = await detectBarcodeFromImage(file);
    if (!code) {
      setBarcodeError(
        "Código de barras não detetado. Introduz os dados do produto manualmente.",
      );
      return;
    }
    applyBarcode(code);
  }

  return (
    <section className="screen product-form">
      <h1>{initial ? "Editar produto" : "Adicionar produto"}</h1>
      <form onSubmit={submit} noValidate data-testid="manual-entry">
        <label>
          Nome do produto
          <input
            data-testid="product-name"
            value={form.name}
            onChange={(e) => patch("name", e.target.value)}
            placeholder="Leite"
            aria-invalid={!!errors.name}
          />
          {errors.name && (
            <small className="error" role="alert">
              {errors.name}
            </small>
          )}
        </label>

        {!initial && (
          <div className="barcode-section">
            {!scanning ? (
              cameraSupported && (
                <button
                  type="button"
                  className="outline"
                  data-testid="scan-barcode"
                  onClick={openScanner}
                >
                  <Barcode size={17} /> Ler código de barras
                </button>
              )
            ) : (
              <div className="barcode-scanner" data-testid="barcode-scanner">
                {cameraStatus === "ready" && (
                  <video
                    ref={videoRef}
                    className="barcode-camera"
                    data-testid="barcode-camera"
                    playsInline
                    muted
                  />
                )}
                {cameraStatus === "ready" && !liveDetectionSupported && (
                  <p className="camera-status" data-testid="live-detection-unsupported">
                    Este navegador não lê códigos de barras pela câmara. Escreve o
                    código abaixo ou preenche os dados manualmente.
                  </p>
                )}
                {cameraStatus === "unavailable" && (
                  <div
                    className="camera-unavailable"
                    data-testid="camera-unavailable"
                    role="alert"
                  >
                    <strong>Câmara indisponível</strong>
                    <span>
                      Podes carregar uma imagem do código de barras ou preencher os
                      dados manualmente.
                    </span>
                  </div>
                )}
                {cameraStatus === "requesting" && (
                  <p className="camera-status">A pedir acesso à câmara...</p>
                )}
                <label>
                  Código de barras
                  <input
                    data-testid="barcode-input"
                    aria-label="Código de barras"
                    inputMode="numeric"
                    autoFocus
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") scanBarcode(e);
                    }}
                  />
                </label>
                <div className="barcode-actions">
                  <button
                    type="button"
                    className="primary"
                    data-testid="confirm-barcode"
                    onClick={scanBarcode}
                    disabled={looking}
                  >
                    {looking ? "A procurar..." : "Procurar produto"}
                  </button>
                  <button
                    type="button"
                    className="outline"
                    onClick={closeScanner}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
            <label className="outline upload-barcode" data-testid="upload-image">
              <input
                type="file"
                accept="image/*"
                data-testid="barcode-image"
                onChange={handleBarcodeImage}
              />
              Carregar imagem do código de barras
            </label>
            {selectedImage && (
              <small data-testid="selected-barcode-image">
                Imagem selecionada: {selectedImage}
              </small>
            )}
            {looking && !scanning && (
              <small className="camera-status" data-testid="product-lookup-loading">
                A procurar produto...
              </small>
            )}
            {autofilled && (
              <small className="camera-status" data-testid="product-autofilled">
                Dados preenchidos automaticamente. Confirma ou ajusta antes de
                guardar.
              </small>
            )}
            {barcodeError && (
              <small className="error" role="alert" data-testid="barcode-error">
                {barcodeError}
              </small>
            )}
            {lookupError && (
              <small className="error" role="alert" data-testid="product-not-found">
                {lookupError}
              </small>
            )}
            {serviceError && (
              <small
                className="error"
                role="alert"
                data-testid="lookup-service-unavailable"
              >
                {serviceError}
              </small>
            )}
          </div>
        )}

        <label>
          Categoria
          <select
            data-testid="product-category"
            value={form.category}
            onChange={(e) => patch("category", e.target.value)}
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {categoryLabel(c)}
              </option>
            ))}
          </select>
        </label>
        {newCategory === null ? (
          <button
            type="button"
            className="link-button"
            data-testid="add-category"
            onClick={() => setNewCategory("")}
          >
            <Plus size={15} /> Adicionar categoria
          </button>
        ) : (
          <div className="chip-entry">
            <input
              data-testid="category-name"
              aria-label="Nome da categoria"
              placeholder="Nova categoria"
              value={newCategory}
              aria-invalid={!!categoryError}
              onChange={(e) => {
                setNewCategory(e.target.value);
                setCategoryError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  saveCategory();
                }
              }}
            />
            <button
              type="button"
              data-testid="save-category"
              aria-label="Guardar categoria"
              onClick={saveCategory}
            >
              <Plus size={17} />
            </button>
          </div>
        )}
        {categoryError && (
          <small className="error" role="alert">
            {categoryError}
          </small>
        )}

        <div className="row-2">
          <label>
            Quantidade
            <input
              data-testid="product-quantity"
              type="number"
              min="0"
              step="any"
              value={form.quantity}
              onChange={(e) => patch("quantity", e.target.value)}
              aria-invalid={!!errors.quantity}
            />
          </label>
          <label>
            Unidade
            <select
              data-testid="product-unit"
              value={form.unit}
              onChange={(e) => patch("unit", e.target.value)}
            >
              {UNITS.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </label>
        </div>
        {errors.quantity && (
          <small className="error" role="alert">
            {errors.quantity}
          </small>
        )}

        <label>
          Data de validade
          <input
            data-testid="product-expiry"
            type="date"
            value={form.expiresAt || ""}
            onChange={(e) => patch("expiresAt", e.target.value)}
            aria-invalid={daysUntil(form.expiresAt) !== null && daysUntil(form.expiresAt) < 0}
          />
        </label>
        {expiryWarning && (
          <small
            className="expiry-warning"
            role="alert"
            data-testid="product-expiry-warning"
          >
            {expiryWarning} Podes guardar o produto na mesma.
          </small>
        )}

        <div className="form-actions">
          <button className="primary" data-testid="save-product" type="submit">
            Guardar produto
          </button>
          <button type="button" className="outline" onClick={onCancel}>
            Cancelar
          </button>
        </div>

        {onDelete &&
          (confirming ? (
            <div className="confirm-box" role="alertdialog">
              <p>Eliminar “{initial.name}” da despensa?</p>
              <div className="form-actions">
                <button
                  type="button"
                  className="danger"
                  data-testid="confirm-delete"
                  onClick={onDelete}
                >
                  Sim, eliminar
                </button>
                <button
                  type="button"
                  className="outline"
                  data-testid="cancel-delete"
                  onClick={() => setConfirming(false)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="outline danger-outline"
              data-testid="delete-product"
              onClick={() => setConfirming(true)}
            >
              <Trash2 size={16} /> Eliminar produto
            </button>
          ))}
      </form>
    </section>
  );
}

export function Pantry({ go }) {
  const { products, addProduct, updateProduct, deleteProduct } = usePantry();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);

  function close() {
    setCreating(false);
    setEditing(null);
  }

  if (creating || editing) {
    return (
      <>
        <header className="sub-head">
          <button aria-label="Voltar à despensa" onClick={close}>
            <ChevronLeft size={20} />
          </button>
          <strong>{creating ? "Novo produto" : "Editar produto"}</strong>
        </header>
        <ProductForm
          initial={editing || undefined}
          onCancel={close}
          onDelete={
            editing
              ? () => {
                  deleteProduct(editing.id);
                  close();
                }
              : undefined
          }
          onSave={(values) => {
            const result = creating
              ? addProduct(values)
              : updateProduct(editing.id, values);
            if (result.ok) close();
            return result;
          }}
        />
      </>
    );
  }

  const q = query.trim().toLowerCase();
  const visible = products
    .filter((p) => p.name.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <section className="screen pantry">
      <header className="sub-head">
        <button
          aria-label="Voltar ao painel"
          onClick={() => go("dashboard")}
        >
          <ChevronLeft size={20} />
        </button>
        <div className="pantry-heading">
          <strong>Despensa</strong>
          <small>{products.length} {products.length === 1 ? "produto" : "produtos"}</small>
        </div>
        <button aria-label="Lista de compras" data-testid="shopping-list-icon" onClick={() => go("shopping")}><ShoppingCart size={20} /></button>
      </header>

      <div className="search-box">
        <Search size={17} />
        <input
          data-testid="pantry-search"
          aria-label="Pesquisar produtos"
          placeholder="Pesquisar produtos"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <button
        className="primary"
        data-testid="add-product"
        onClick={() => setCreating(true)}
      >
        <Plus size={18} /> Adicionar produto
      </button>

      <div className="product-list" data-testid="product-list">
        {visible.map((p) => (
          <button
            key={p.id}
            className={`product-card ${isExpiringSoon(p) ? "expiring-soon" : ""}`}
            data-testid={`product-${p.name}`}
            aria-label={`Abrir ${p.name}`}
            onClick={() => setEditing(p)}
          >
            <span>
              <strong>{p.name}</strong>
              <small data-testid="product-category-label">{categoryLabel(p.category)}</small>
            </span>
            <span className="product-meta">
              <b data-testid="product-quantity-label">
                {p.quantity} {p.unit}
              </b>
              <small>{expiryLabel(p)}</small>
            </span>
          </button>
        ))}
        {products.length === 0 && (
          <div className="empty-alert">A despensa está vazia.</div>
        )}
        {products.length > 0 && visible.length === 0 && (
          <div className="empty-alert">Nenhum produto encontrado.</div>
        )}
      </div>

      <BottomNav
        current="pantry"
        onNavigate={(key) =>
          go(
            key === "home"
              ? "dashboard"
              : key === "pantry"
                ? "pantry"
                : key === "recipes"
                  ? "recipes"
                  : key === "book"
                  ? "recipe-book"
                  : key === "settings"
                  ? "settings"
                  : "future",
          )
        }
      />
    </section>
  );
}
