import type { Metadata } from "next";
import Link from "next/link";
import { DISCLAIMER, PLAN, formatCop } from "@arrox/shared";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Términos y condiciones" };

export default function TerminosPage() {
  return (
    <LegalPage title="Términos y condiciones" updated="[fecha de publicación]">
      <p>
        Estos términos regulan el uso de Arrox (la «Plataforma»), operada por [Razón social], identificada con NIT
        [número], con domicilio en [ciudad], Colombia (en adelante, «Arrox»). Al crear una cuenta aceptas estos
        términos.
      </p>

      <h2>1. Qué ofrece Arrox</h2>
      <p>
        Arrox es un servicio de información por suscripción que muestra precios de referencia del arroz en Colombia y
        estimaciones sobre su comportamiento futuro (las «Predicciones»), pensado para tiendas y negocios de barrio.
      </p>

      <h2>2. Las predicciones no son una garantía</h2>
      <p>{DISCLAIMER}</p>
      <ul>
        <li>
          La información es de carácter informativo y no constituye asesoría financiera, comercial ni de inversión.
        </li>
        <li>Las decisiones de compra, venta o fijación de precios son responsabilidad exclusiva del usuario.</li>
        <li>
          Arrox no responde por pérdidas o lucro cesante derivados del uso de la información, salvo dolo o culpa grave.
        </li>
      </ul>

      <h2>3. Cuenta y uso permitido</h2>
      <ul>
        <li>Debes ser mayor de edad y entregar datos veraces.</li>
        <li>La cuenta es personal; eres responsable de cuidar tu contraseña.</li>
        <li>
          No está permitido revender, copiar masivamente o redistribuir la información de la Plataforma sin autorización
          escrita.
        </li>
      </ul>

      <h2>4. Precio, prueba gratis y pagos</h2>
      <ul>
        <li>
          El plan cuesta {formatCop(PLAN.priceCop)} por cada periodo de {PLAN.periodDays} días. Las cuentas nuevas
          tienen {PLAN.trialDays} días de prueba gratis.
        </li>
        <li>
          Los pagos se procesan a través de Wompi (Bancolombia). Arrox no almacena los datos completos de tu tarjeta.
        </li>
        <li>
          Si activas el pago automático, autorizas el cobro recurrente al medio de pago inscrito al final de la prueba y
          de cada periodo, hasta que lo canceles.
        </li>
        <li>
          Si un cobro falla, tendrás {PLAN.graceDays} días de gracia para ponerte al día antes de que se suspenda el
          acceso.
        </li>
      </ul>

      <h2>5. Cancelación y derecho de retracto</h2>
      <p>
        Puedes cancelar en cualquier momento desde «Mi suscripción». Conservas el acceso hasta el final del periodo ya
        pagado y no se hacen más cobros. [Revisar con abogado: aplicación del derecho de retracto del artículo 47 de la
        Ley 1480 de 2011 (Estatuto del Consumidor) y política de reembolsos.]
      </p>

      <h2>6. Disponibilidad y cambios</h2>
      <p>
        Hacemos lo posible por mantener la Plataforma disponible, pero puede haber interrupciones por mantenimiento o
        causas ajenas. Podemos actualizar estos términos; si el cambio es importante te avisaremos dentro de la
        Plataforma con anticipación.
      </p>

      <h2>7. Datos personales</h2>
      <p>
        El tratamiento de tus datos se rige por nuestra{" "}
        <Link href="/privacidad" className="enlace">
          Política de tratamiento de datos personales
        </Link>
        .
      </p>

      <h2>8. Ley aplicable y contacto</h2>
      <p>
        Estos términos se rigen por las leyes de la República de Colombia. Para peticiones, quejas o reclamos escribe a
        [correo de contacto] o al [teléfono]. También puedes acudir a la Superintendencia de Industria y Comercio.
      </p>
    </LegalPage>
  );
}
