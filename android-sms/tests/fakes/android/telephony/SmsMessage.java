package android.telephony;
public class SmsMessage {
    private final String origen, cuerpo;
    public SmsMessage(String origen, String cuerpo) { this.origen=origen; this.cuerpo=cuerpo; }
    public String getDisplayOriginatingAddress() { return origen; }
    public String getMessageBody() { return cuerpo; }
}
