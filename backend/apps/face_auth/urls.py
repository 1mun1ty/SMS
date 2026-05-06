from django.urls import path

from .views import FaceLoginView, RegisterFaceView, VerifyIdentityView

urlpatterns = [
    path("verify-identity/", VerifyIdentityView.as_view(), name="verify-identity"),
    path("register-face/", RegisterFaceView.as_view(), name="register-face"),
    path("face-login/", FaceLoginView.as_view(), name="face-login"),
]
