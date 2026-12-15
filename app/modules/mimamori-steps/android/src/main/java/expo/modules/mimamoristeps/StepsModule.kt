package expo.modules.mimamoristeps

import android.Manifest
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.hardware.*
import android.os.*
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.text.SimpleDateFormat
import java.util.*

private const val CHANNEL = "walking"
private fun Context.prefs() = getSharedPreferences("walking", Context.MODE_PRIVATE)
private fun Context.allowed() = Build.VERSION.SDK_INT < 29 ||
  checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED
private fun Context.startWalking() {
  val intent = Intent(this, StepService::class.java)
  if (Build.VERSION.SDK_INT >= 26) startForegroundService(intent) else startService(intent)
}

private class Ledger(ctx: Context): SQLiteOpenHelper(ctx, "walking.db", null, 1) {
  override fun onCreate(db: SQLiteDatabase) {
    db.execSQL("CREATE TABLE total(owner INTEGER,day TEXT,steps INTEGER,PRIMARY KEY(owner,day))")
    db.execSQL("CREATE TABLE baseline(id INTEGER PRIMARY KEY,owner INTEGER,boot INTEGER,reading INTEGER)")
  }
  override fun onUpgrade(db: SQLiteDatabase, old: Int, next: Int) = Unit

  // Persist the hardware watermark and the increment together, even across process death.
  fun record(owner: Int, boot: Int, reading: Long, day: String) {
    val db = writableDatabase
    db.beginTransaction()
    try {
      val previous = db.rawQuery("SELECT reading FROM baseline WHERE id=1 AND owner=? AND boot=?",
        arrayOf(owner.toString(), boot.toString())).use { if (it.moveToFirst()) it.getLong(0) else null }
      if (previous == null || previous != reading) {
        db.execSQL("INSERT OR REPLACE INTO baseline VALUES(1,?,?,?)",arrayOf<Any>(owner,boot,reading))
        val delta = (reading - (previous ?: reading)).coerceAtLeast(0)
        db.execSQL("INSERT OR IGNORE INTO total VALUES(?,?,0)",arrayOf<Any>(owner,day))
        db.execSQL("UPDATE total SET steps=steps+? WHERE owner=? AND day=?",arrayOf<Any>(delta,owner,day))
      }
      db.setTransactionSuccessful()
    } finally { db.endTransaction() }
  }

  fun history(owner: Int): Map<String,Int> {
    val result = mutableMapOf<String,Int>()
    readableDatabase.rawQuery("SELECT day,steps FROM total WHERE owner=? ORDER BY day DESC LIMIT 31",
      arrayOf(owner.toString())).use { while(it.moveToNext()) result[it.getString(0)] = it.getInt(1) }
    return result
  }
}

class StepsModule: Module() {
  override fun definition() = ModuleDefinition {
    Name("MimamoriSteps")
    AsyncFunction("select") { owner: Int, language: String ->
      val ctx = requireNotNull(appContext.reactContext).applicationContext
      val prefs = ctx.prefs()
      val old = prefs.getInt("owner",0)
      if (owner != old) {
        prefs.edit().putInt("owner",0).commit()
        ctx.stopService(Intent(ctx, StepService::class.java))
        Ledger(ctx).use { it.writableDatabase.delete("baseline",null,null) }
      }
      if(owner > 0 && ctx.allowed()) {
        prefs.edit().putInt("owner",owner).putString("language",language).commit()
        ctx.startWalking()
      } else {
        prefs.edit().putInt("owner",0).commit()
        ctx.stopService(Intent(ctx,StepService::class.java))
      }
      Unit
    }
    AsyncFunction("snapshot") { owner: Int ->
      val ctx = requireNotNull(appContext.reactContext).applicationContext
      val days = Ledger(ctx).use { it.history(owner) }
      mapOf("days" to days, "running" to (owner > 0 && StepService.active == owner))
    }
  }
}

class StepBoot: BroadcastReceiver() {
  override fun onReceive(ctx: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_BOOT_COMPLETED && ctx.allowed() && ctx.prefs().getInt("owner",0)>0)
      runCatching { ctx.startWalking() }
  }
}

class StepService: Service(), SensorEventListener {
  companion object { @Volatile var active = 0 }
  private val manager by lazy { getSystemService(SensorManager::class.java) }
  private val ledger by lazy { Ledger(this) }
  private val boot by lazy { Settings.Global.getInt(contentResolver,Settings.Global.BOOT_COUNT,-1) }
  private val worker = HandlerThread("StepLedger")
  private var owner = 0
  override fun onCreate() { super.onCreate(); worker.start() }
  override fun onBind(intent: Intent?) = null
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val id = prefs().getInt("owner",0)
    val sensor = manager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
    if (!allowed() || sensor == null || id == 0) { stopSelf(); return START_NOT_STICKY }
    val config = android.content.res.Configuration(resources.configuration)
    config.setLocale(Locale.forLanguageTag(prefs().getString("language","vi") ?: "vi"))
    val text = createConfigurationContext(config).getString(R.string.mimamori_walking)
    val nm = getSystemService(NotificationManager::class.java)
    val builder = if (Build.VERSION.SDK_INT >= 26) {
      nm.createNotificationChannel(NotificationChannel(CHANNEL,text,NotificationManager.IMPORTANCE_LOW))
      Notification.Builder(this,CHANNEL)
    } else Notification.Builder(this)
    val open = packageManager.getLaunchIntentForPackage(packageName)
    if (open != null) builder.setContentIntent(PendingIntent.getActivity(this,0,open,PendingIntent.FLAG_IMMUTABLE))
    val note = builder.setSmallIcon(applicationInfo.icon).setContentTitle(getString(applicationInfo.labelRes))
      .setContentText(text).setOngoing(true).setOnlyAlertOnce(true).build()
    if(Build.VERSION.SDK_INT >= 34) startForeground(7351,note,ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
    else startForeground(7351,note)
    if (owner != id) {
      owner = id
      if(!manager.registerListener(this,sensor,SensorManager.SENSOR_DELAY_NORMAL,Handler(worker.looper))) {
        stopSelf(); return START_NOT_STICKY
      }
      active = id
    }
    return START_STICKY
  }
  override fun onSensorChanged(event: SensorEvent) {
    val id = active
    val raw = event.values.firstOrNull() ?: return
    if(id<=0 || prefs().getInt("owner",0)!=id || !raw.isFinite() || raw<0) return
    val whenMs = System.currentTimeMillis() - (SystemClock.elapsedRealtimeNanos()-event.timestamp)/1000000
    val day = SimpleDateFormat("yyyy-MM-dd",Locale.US).format(Date(whenMs))
    try { ledger.record(id,boot,raw.toLong(),day) }
    catch (_: android.database.SQLException) { stopSelf() }
  }
  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
  override fun onDestroy() {
    active = 0
    manager.unregisterListener(this)
    Handler(worker.looper).post { ledger.close() }
    worker.quitSafely()
    super.onDestroy()
  }
}
