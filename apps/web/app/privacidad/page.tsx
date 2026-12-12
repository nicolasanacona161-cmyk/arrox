import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Política de tratamiento de datos" };

export default function PrivacidadPage() {
  return (
    <LegalPage title="Política de tratamiento de datos personales" updated="[fecha de publicación]">
      <p>
        En cumplimiento de la Ley Estatutaria 1581 de 2012, el Decreto 1377 de 2013 (compilado en el Decreto 1074 de
        2015) y demás normas concordantes, [Razón social], NIT [número], con domicilio en [dirección, ciudad] y correo
        [correo de contacto] (el «Responsable»), adopta la siguiente política para el tratamiento de los datos
        personales de los usuarios de Arrox.
      </p>

      <h2>1. Datos que recolectamos</h2>
      <ul>
        <li>Identificación y contacto: nombre, nombre del negocio, correo electrónico, número de celular y ciudad.</li>
        <li>Datos de la cuenta: contraseña (guardada cifrada de forma irreversible), fecha de registro e ingresos.</li>
        <li>
          Datos de pago: referencias de las transacciones y los últimos dígitos del medio de pago. Los datos completos
          de la tarjeta los recibe directamente Wompi; Arrox no los almacena.
        </li>
        <li>Preferencias, como la autorización para recibir alertas por WhatsApp.</li>
      </ul>
      <p>No recolectamos datos sensibles ni datos de niñas, niños o adolescentes.</p>

      <h2>2. Finalidades</h2>
      <ul>
        <li>Crear y administrar tu cuenta y prestarte el servicio contratado.</li>
        <li>Procesar los pagos de la suscripción y emitir los soportes correspondientes.</li>
        <li>
          Enviarte avisos sobre el servicio (nuevas predicciones, estado de la suscripción) dentro de la Plataforma.
        </li>
        <li>Enviarte alertas por WhatsApp, solo si lo autorizas expresamente.</li>
        <li>Atender peticiones, quejas y reclamos, y cumplir obligaciones legales.</li>
        <li>Elaborar estadísticas internas de uso con datos agregados o anonimizados.</li>
      </ul>

      <h2>3. Derechos del titular</h2>
      <p>Como titular de los datos tienes derecho a:</p>
      <ul>
        <li>Conocer, actualizar y rectificar tus datos personales.</li>
        <li>Solicitar prueba de la autorización otorgada.</li>
        <li>Ser informado sobre el uso que se ha dado a tus datos.</li>
        <li>Presentar quejas ante la Superintendencia de Industria y Comercio (SIC).</li>
        <li>
          Revocar la autorización y/o pedir la supresión de los datos cuando no exista un deber legal de conservarlos.
        </li>
        <li>Acceder gratuitamente a tus datos personales.</li>
      </ul>

      <h2>4. Cómo ejercer tus derechos</h2>
      <p>
        Escribe a [correo de contacto] indicando tu nombre, correo registrado y la solicitud. Las consultas se responden
        en máximo diez (10) días hábiles y los reclamos en máximo quince (15) días hábiles, prorrogables en los términos
        del artículo 15 de la Ley 1581 de 2012.
      </p>

      <h2>5. Encargados y transferencias</h2>
      <p>
        Para prestar el servicio compartimos los datos estrictamente necesarios con encargados como el procesador de
        pagos (Wompi), proveedores de alojamiento en la nube y de envío de correos. [Revisar con abogado: listado de
        encargados, transmisiones internacionales y contratos de transmisión.]
      </p>

      <h2>6. Seguridad y conservación</h2>
      <p>
        Aplicamos medidas técnicas y administrativas razonables (cifrado en tránsito, contraseñas con hash, control de
        accesos y registro de auditoría). Conservamos los datos mientras la cuenta esté activa y durante el tiempo que
        exijan las normas contables y tributarias.
      </p>

      <h2>7. Vigencia</h2>
      <p>
        Esta política rige desde [fecha]. Los cambios sustanciales se informarán dentro de la Plataforma antes de
        aplicarse.
      </p>
    </LegalPage>
  );
}
