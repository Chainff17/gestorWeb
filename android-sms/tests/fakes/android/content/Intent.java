package android.content;
import android.telephony.SmsMessage;
public class Intent {
    private final String action; public final SmsMessage[] partes;
    public Intent(String action, SmsMessage... partes) { this.action=action; this.partes=partes; }
    public String getAction() { return action; }
}
