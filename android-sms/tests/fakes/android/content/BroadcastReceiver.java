package android.content;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
public abstract class BroadcastReceiver {
    public static PendingResult ultimo;
    public abstract void onReceive(Context context, Intent intent);
    public PendingResult goAsync() { ultimo = new PendingResult(); return ultimo; }
    public static class PendingResult {
        private final CountDownLatch done = new CountDownLatch(1);
        public void finish() { done.countDown(); }
        public boolean await() throws InterruptedException { return done.await(5, TimeUnit.SECONDS); }
    }
}
