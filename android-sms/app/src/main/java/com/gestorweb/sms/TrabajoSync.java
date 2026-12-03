package com.gestorweb.sms;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;

public final class TrabajoSync extends JobService {
    private static final int JOB_ID=672483;
    static void programar(Context c) {
        JobScheduler js=(JobScheduler)c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        JobInfo job=new JobInfo.Builder(JOB_ID,new ComponentName(c,TrabajoSync.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setMinimumLatency(1000)
                .setBackoffCriteria(30000,JobInfo.BACKOFF_POLICY_EXPONENTIAL).build();
        js.schedule(job);
    }
    @Override public boolean onStartJob(JobParameters params) {
        new Thread(() -> { boolean reintentar=false; try { Nube.sincronizar(getApplicationContext()); }
            catch(Exception e) { reintentar=true; } jobFinished(params,reintentar); }).start(); return true;
    }
    @Override public boolean onStopJob(JobParameters params) { return true; }
}
