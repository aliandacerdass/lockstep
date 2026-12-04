package com.lockstep

import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.widget.ScrollView

/** DECLARED MOCK: mobile money -> USDC. In the demo the payment is made in the web demo app. */
class PayMockActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val s = AppState.current
        val col = Ui.column(this, 24).apply {
            addView(Ui.badge(context, "MOCK", Ui.AMBER))
            addView(Ui.text(context, "Mobile money", 32f, Ui.INK, true).apply { setPadding(0, Ui.dp(context, 16), 0, 0) })
            addView(Ui.card(context, Ui.row(context, "Amount due", Ui.usdc(s.amountDue)), Ui.row(context, "Loan", "#${s.view?.loanId ?: "—"}")))
            addView(Ui.text(
                context,
                "This screen is a mock. In production the borrower pays with mobile money (e.g. Kotani Pay or " +
                    "Fonbnk) and it settles as USDC on Avalanche C-Chain.\n\nFor this demo, the payment is made in the " +
                    "LOCKSTEP web demo. Once it confirms on Fuji, this phone reads the new paidUntil and unlocks " +
                    "within seconds.",
                18f, Ui.INK,
            ).apply { setPadding(0, Ui.dp(context, 16), 0, 0) })
            addView(Ui.button(context, "Back", Ui.INK) { finish() })
        }
        setContentView(ScrollView(this).apply { setBackgroundColor(Color.WHITE); addView(col) })
    }
}
