/*
 * Copyright (C) 2026 The Android Open Source Project
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package com.android.longscreenshot.test

import android.content.ComponentName
import android.content.Intent
import android.graphics.Rect
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MaterialTheme {
                Surface(
                    modifier = Modifier.fillMaxSize().systemBarsPadding(),
                    color = MaterialTheme.colorScheme.background,
                ) {
                    MainScreen { intent -> startActivity(intent) }
                }
            }
        }
    }
}

data class TestTarget(
    val name: String,
    val componentName: ComponentName,
    val supportsPadding: Boolean = true,
    val supportsGroupLabeling: Boolean = false,
)

@Composable
fun MainScreen(onNavigate: (Intent) -> Unit) {
    val context = LocalContext.current
    val configuration = LocalConfiguration.current
    val density = LocalDensity.current

    val screenWidthPx = with(density) { configuration.screenWidthDp.dp.roundToPx() }
    val screenHeightPx = with(density) { configuration.screenHeightDp.dp.roundToPx() }

    val targets =
        listOf(
            TestTarget(
                "ScrollView (Framework)",
                ComponentName(context, "com.android.longscreenshot.test.ScrollViewActivity"),
            ),
            TestTarget(
                "ListView (Framework)",
                ComponentName(context, "com.android.longscreenshot.test.ListViewActivity"),
            ),
            TestTarget(
                "RecyclerView (AndroidX)",
                ComponentName(context, "com.android.longscreenshot.test.RecyclerViewActivity"),
                supportsGroupLabeling = true,
            ),
            TestTarget(
                "NestedScrollView (AndroidX)",
                ComponentName(context, "com.android.longscreenshot.test.NestedScrollViewActivity"),
                supportsGroupLabeling = true,
                supportsPadding = false,
            ),
            TestTarget(
                "RecyclerView Grid (AndroidX)",
                ComponentName(context, "com.android.longscreenshot.test.RecyclerViewGridActivity"),
                supportsGroupLabeling = true,
            ),
            TestTarget(
                "CoordinatorLayout (Material)",
                ComponentName(context, "com.android.longscreenshot.test.CoordinatorLayoutActivity"),
                supportsGroupLabeling = true,
                supportsPadding = false,
            ),
            TestTarget(
                "PullToRefresh RecyclerView (AndroidX)",
                ComponentName(
                    context,
                    "com.android.longscreenshot.test.PullToRefreshRecyclerViewActivity",
                ),
                supportsGroupLabeling = true,
                supportsPadding = false,
            ),
            TestTarget(
                "Column (Compose)",
                ComponentName(context, "com.android.longscreenshot.test.ComposeColumnActivity"),
            ),
            TestTarget(
                "LazyColumn (Compose)",
                ComponentName(context, "com.android.longscreenshot.test.ComposeLazyColumnActivity"),
            ),
            TestTarget(
                "LazyVerticalGrid (Compose)",
                ComponentName(
                    context,
                    "com.android.longscreenshot.test.ComposeLazyVerticalGridActivity",
                ),
            ),
        )

    Column(modifier = Modifier.fillMaxSize().padding(16.dp)) {
        Text(
            text = "A set of test targets for long screenshot functionality testing",
            style = MaterialTheme.typography.headlineMedium,
            modifier = Modifier.padding(bottom = 16.dp),
        )
        LazyColumn {
            itemsIndexed(targets) { index, target ->
                var usePadding by remember { mutableStateOf(false) }
                var useGroupLabeling by remember { mutableStateOf(false) }

                @OptIn(ExperimentalLayoutApi::class)
                FlowRow(
                    modifier =
                        Modifier.fillMaxWidth()
                            .clickable {
                                val intent = Intent()
                                intent.component = target.componentName
                                if (usePadding) {
                                    val paddingX = screenWidthPx / 3
                                    val paddingY = screenHeightPx / 3
                                    intent.putExtra(
                                        BaseLegacyViewActivity.EXTRA_PADDING_RECT,
                                        Rect(paddingX, paddingY, paddingX, paddingY),
                                    )
                                }
                                if (target.supportsGroupLabeling && useGroupLabeling) {
                                    intent.putExtra("enable_group_labeling", true)
                                }
                                onNavigate(intent)
                            }
                            .padding(16.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = target.name,
                        style = MaterialTheme.typography.titleMedium,
                        modifier = Modifier.align(Alignment.CenterVertically),
                    )
                    if (target.supportsGroupLabeling) {
                        LabeledCheckbox(
                            label = "Group Labels",
                            checked = useGroupLabeling,
                            onCheckedChange = { useGroupLabeling = it },
                            modifier = Modifier.align(Alignment.CenterVertically),
                        )
                    }
                    LabeledCheckbox(
                        label = "1/3 Padding",
                        checked = usePadding,
                        onCheckedChange = { usePadding = it },
                        modifier = Modifier.align(Alignment.CenterVertically),
                    )
                }

                if (index < targets.size - 1) {
                    HorizontalDivider()
                }
            }
        }
    }
}

@Composable
fun LabeledCheckbox(
    label: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.clickable { onCheckedChange(!checked) },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodyMedium,
            modifier = Modifier.padding(start = 8.dp),
        )
        Checkbox(checked = checked, onCheckedChange = null)
    }
}
