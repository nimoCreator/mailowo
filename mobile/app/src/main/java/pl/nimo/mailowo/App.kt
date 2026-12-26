package pl.nimo.mailowo

import android.app.Application
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.MainScope

class App : Application() {
    val scope: CoroutineScope = MainScope()
    lateinit var store: Store
    lateinit var sync: Sync
    lateinit var web: WebViews
    lateinit var checker: Checker
    lateinit var updater: Updater

    override fun onCreate() {
        super.onCreate()
        store = Store(this)
        sync = Sync(store)
        web = WebViews(this)
        checker = Checker(this)
        updater = Updater(this)
        Notifier.createChannel(this)
        CheckWorker.schedule(this)
    }
}
